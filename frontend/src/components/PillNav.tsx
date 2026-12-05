import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import './PillNav.css'

export interface PillNavItem {
  label: string
  href: string
  icon?: React.ReactNode
}

interface PillNavProps {
  items: PillNavItem[]
  activeHref?: string
}

/**
 * 胶囊导航栏 — 参考 React Bits PillNav，适配暗色主题。
 * hover 时圆形从底部扩散覆盖，文字上推并切换为强调色。
 */
export default function PillNav({ items, activeHref }: PillNavProps) {
  const circleRefs = useRef<(HTMLSpanElement | null)[]>([])
  const tlRefs = useRef<any[]>([])
  const activeTweenRefs = useRef<any[]>([])
  const navItemsRef = useRef<HTMLUListElement | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)

  // 严格对齐官方 pN.js 的动效参数
  const ease = 'power3.easeOut'

  useEffect(() => {
    let kill = false

    import('gsap').then((mod) => {
      if (kill) return
      const gsap = mod.gsap

      const layout = () => {
        circleRefs.current.forEach((circle) => {
          if (!circle?.parentElement) return
          const pill = circle.parentElement
          const rect = pill.getBoundingClientRect()
          const { width: w, height: h } = rect
          // 官方公式：圆形半径需同时覆盖宽度和高度
          const R = ((w * w) / 4 + h * h) / (2 * h)
          const D = Math.ceil(2 * R) + 2
          const delta = Math.ceil(R - Math.sqrt(Math.max(0, R * R - (w * w) / 4))) + 1
          const originY = D - delta

          circle.style.width = `${D}px`
          circle.style.height = `${D}px`
          circle.style.bottom = `-${delta}px`

          gsap.set(circle, {
            xPercent: -50,
            scale: 0,
            transformOrigin: `50% ${originY}px`,
          })

          const label = pill.querySelector('.pn-label')
          const hoverLabel = pill.querySelector('.pn-label-hover')

          if (label) gsap.set(label, { y: 0 })
          if (hoverLabel) gsap.set(hoverLabel, { y: h + 12, opacity: 0 })

          const index = circleRefs.current.indexOf(circle)
          if (index === -1) return

          tlRefs.current[index]?.kill()
          const tl = gsap.timeline({ paused: true })

          tl.to(circle, { scale: 1.2, xPercent: -50, duration: 2, ease, overwrite: 'auto' }, 0)
          if (label) tl.to(label, { y: -(h + 8), duration: 2, ease, overwrite: 'auto' }, 0)
          if (hoverLabel) {
            // 官方做法：hover 标签从更远处（h+100）飞入，配合长 duration 形成丝滑缓动
            gsap.set(hoverLabel, { y: Math.ceil(h + 100), opacity: 0 })
            tl.to(hoverLabel, { y: 0, opacity: 1, duration: 2, ease, overwrite: 'auto' }, 0)
          }

          tlRefs.current[index] = tl
        })
      }

      layout()
      const onResize = () => layout()
      window.addEventListener('resize', onResize)
      if (document.fonts?.ready) document.fonts.ready.then(layout).catch(() => {})

      // 入场：官方用 width 0 -> auto 的展开
      const navItems = navItemsRef.current
      if (navItems) {
        gsap.set(navItems, { width: 0, overflow: 'hidden' })
        gsap.to(navItems, { width: 'auto', duration: 0.6, ease })
      }

      cleanupRef.current = () => {
        window.removeEventListener('resize', onResize)
      }
    })

    return () => {
      kill = true
      cleanupRef.current?.()
      cleanupRef.current = null
    }
  }, [items])

  const handleEnter = (i: number) => {
    const tl = tlRefs.current[i]
    if (!tl) return
    activeTweenRefs.current[i]?.kill()
    activeTweenRefs.current[i] = tl.tweenTo(tl.duration(), { duration: 0.3, ease, overwrite: 'auto' })
  }

  const handleLeave = (i: number) => {
    const tl = tlRefs.current[i]
    if (!tl) return
    activeTweenRefs.current[i]?.kill()
    activeTweenRefs.current[i] = tl.tweenTo(0, { duration: 0.2, ease, overwrite: 'auto' })
  }

  return (
    <nav className="pn-bar" aria-label="主导航">
      <ul className="pn-list" role="menubar" ref={navItemsRef}>
        {items.map((item, i) => {
          // 最长前缀匹配：找到 activeHref 的所有匹配项中 href 最长的，只激活它
          const isExact = activeHref === item.href
          const isPrefix = activeHref ? activeHref.startsWith(item.href + '/') : false
          const matchLen = isExact ? item.href.length : isPrefix ? item.href.length : 0
          // 计算是否有其他更长的匹配
          const hasLongerMatch = items.some(
            (o) => o !== item && (activeHref === o.href || (activeHref ? activeHref.startsWith(o.href + '/') : false)) && o.href.length > matchLen
          )
          const active = (isExact || isPrefix) && !hasLongerMatch
          return (
            <li key={item.href} role="none">
              <Link
                to={item.href}
                role="menuitem"
                className={`pn-pill${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onMouseEnter={() => handleEnter(i)}
                onMouseLeave={() => handleLeave(i)}
              >
                <span
                  className="pn-hover-circle"
                  aria-hidden="true"
                  ref={(el) => {
                    circleRefs.current[i] = el
                  }}
                />
                <span className="pn-label-stack">
                  <span className="pn-label">
                    {item.icon}
                    {item.label}
                  </span>
                  <span className="pn-label-hover" aria-hidden="true">
                    {item.icon}
                    {item.label}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
