import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Volume2, VolumeX } from 'lucide-react'
import { SHOWCASE_REELS, type ShowcaseReelItem, type TemplateCategory } from './homeData'

interface HomeCarouselBackgroundProps {
  mode: 'focus' | 'browse'
  category: TemplateCategory
  composerExpanded: boolean
  copiedReelId: string | null
  onWheelEngage: () => void
  onRemix: (reel: ShowcaseReelItem) => void
  onCopyPrompt: (reel: ShowcaseReelItem) => void
}

interface WorldTileDef {
  reelId: string
  x: number
  y: number
  w: number
  h: number
}

interface TileInstance {
  key: string
  reel: ShowcaseReelItem
  wx: number
  wy: number
  w: number
  h: number
}

/* 1520 × 1040 无缝周期 2D 瀑布流基底（13 张独立影视镜头，全方向 24px 等距缝隙，零重叠） */
const WORLD_W = 1520
const WORLD_H = 1040
const PERIOD_W = WORLD_W * 2
const PERIOD_H = WORLD_H * 2

const WORLD_LAYOUT: WorldTileDef[] = [
  // Col 0 (x=12, w=232)
  { reelId: 'mirror-steps', x: 12, y: 12, w: 232, h: 366 },
  { reelId: 'actor-portrait', x: 12, y: 402, w: 232, h: 290 },
  { reelId: 'editorial-closeup', x: 12, y: 716, w: 232, h: 312 },
  // Col 1 (x=268, w=424) — 中心焦点列（宽屏大片 + 双竖屏人像节奏，对标 Pika 构图）
  { reelId: 'rain-harbor', x: 268, y: 66, w: 424, h: 268 },
  { reelId: 'vintage-radio', x: 268, y: 358, w: 200, h: 396 },
  { reelId: 'trench-portrait', x: 492, y: 358, w: 200, h: 396 },
  { reelId: 'moon-bridge', x: 268, y: 778, w: 424, h: 304 },
  // Col 2 (x=716, w=420)
  { reelId: 'sleeper-train', x: 716, y: 16, w: 420, h: 312 },
  { reelId: 'night-store', x: 716, y: 352, w: 420, h: 318 },
  { reelId: 'night-station', x: 716, y: 694, w: 420, h: 338 },
  // Col 3 (x=1160, w=348)
  { reelId: 'director-filmstrip', x: 1160, y: 110, w: 348, h: 296 },
  { reelId: 'obsidian-silk', x: 1160, y: 430, w: 348, h: 312 },
  { reelId: 'wabi-shadow', x: 1160, y: 766, w: 348, h: 360 },
]

function wrapDelta(delta: number, period: number): number {
  const half = period / 2
  let d = ((delta + half) % period + period) % period - half
  if (d < -half) d += period
  return d
}

/**
 * 2D 鼠标滚轮 & 拖拽驱动的无限径向透视视频画布（参考 Pika Video Studio Pro）：
 * - 非静态自动轮播：由鼠标滚轮（支持纵向/横向）与指针拖拽实时驱动平滑惯性滑动
 * - 径向焦点景深：靠近视口中心的卡片 100% 缩放聚焦并激活视频/动态预览，边缘卡片按距离柔和缩小淡出
 * - 单卡片激活架构：仅当前居中/悬停卡片挂载 <video data-wall-clip="true"> 或动态推进预览，稳定 60fps
 * - 双重快捷操作：点击偏离中心卡片平滑居中聚焦；点击「复制提示词」或已居中卡片一键复制提示词；点击「做同款」回填创作台
 */
export default function HomeCarouselBackground({
  mode,
  category,
  composerExpanded,
  copiedReelId,
  onWheelEngage,
  onRemix,
  onCopyPrompt,
}: HomeCarouselBackgroundProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const tileElMapRef = useRef<Map<string, HTMLElement>>(new Map())
  const rafRef = useRef<number | null>(null)

  // 相机世界坐标（初始对准 Col 1 的「雨夜霓虹港」附近，呈现平衡对称的电影构图）
  const panRef = useRef({ x: 480, y: 260 })
  const targetPanRef = useRef({ x: 480, y: 260 })
  const modeRef = useRef(mode)
  const categoryRef = useRef(category)
  const composerExpandedRef = useRef(composerExpanded)
  const onWheelEngageRef = useRef(onWheelEngage)

  // 指针拖拽状态
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    vx: 0,
    vy: 0,
  })
  const suppressClickRef = useRef(false)

  const [centerTileKey, setCenterTileKey] = useState<string>('0-0-rain-harbor')
  const [hoveredTileKey, setHoveredTileKey] = useState<string | null>(null)
  const [muted, setMuted] = useState(true)

  const centerKeyRef = useRef(centerTileKey)

  useEffect(() => {
    modeRef.current = mode
  }, [mode])

  useEffect(() => {
    categoryRef.current = category
  }, [category])

  useEffect(() => {
    composerExpandedRef.current = composerExpanded
  }, [composerExpanded])

  useEffect(() => {
    onWheelEngageRef.current = onWheelEngage
  }, [onWheelEngage])

  // 构建 2×2 平铺的 52 张循环卡片实例（周期 3040 × 2080，在 4K 屏下也零边缘跳变）
  const instances = useMemo<TileInstance[]>(() => {
    const byId = new Map(SHOWCASE_REELS.map((r) => [r.id, r]))
    const list: TileInstance[] = []
    for (let gx = 0; gx < 2; gx++) {
      for (let gy = 0; gy < 2; gy++) {
        for (const def of WORLD_LAYOUT) {
          const reel = byId.get(def.reelId)
          if (!reel) continue
          list.push({
            key: `${gx}-${gy}-${def.reelId}`,
            reel,
            wx: def.x + gx * WORLD_W + def.w / 2,
            wy: def.y + gy * WORLD_H + def.h / 2,
            w: def.w,
            h: def.h,
          })
        }
      }
    }
    return list
  }, [])

  const instancesRef = useRef(instances)
  instancesRef.current = instances

  // 核心每帧几何与径向景深更新（直接写 GPU transform，零 React 重渲染）
  const renderFrame = useCallback(() => {
    const stage = stageRef.current
    if (!stage) return
    const vw = stage.clientWidth || 1200
    const vh = stage.clientHeight || 750
    const isBrowse = modeRef.current === 'browse'
    const activeCat = categoryRef.current

    // 移动端自适应缩放基础卡片尺寸，避免单卡撑满小屏
    const baseScale = vw < 640 ? 0.62 : vw < 960 ? 0.82 : 1

    // 浏览态下中心焦点微微上移（避开底部紧凑输入胶囊）；欢迎态居中展示
    const cx = vw * 0.5
    const cy = isBrowse ? (composerExpandedRef.current ? vh * 0.36 : vh * 0.51) : vh * 0.48
    const rx = Math.max(vw * 0.54, 320)
    const ry = Math.max(vh * 0.56, 260)

    const px = panRef.current.x
    const py = panRef.current.y

    let bestKey = centerKeyRef.current
    let bestDist = Infinity

    for (const inst of instancesRef.current) {
      const el = tileElMapRef.current.get(inst.key)
      if (!el) continue

      const rawDx = wrapDelta(inst.wx - px, PERIOD_W) * baseScale
      const rawDy = wrapDelta(inst.wy - py, PERIOD_H) * baseScale

      const normDist = Math.hypot(rawDx / rx, rawDy / ry)
      const clamped = Math.min(1, Math.max(0, normDist))
      const smooth = clamped * clamped * (3 - 2 * clamped)

      // 仿 Pika 径向景深缩放（中心 1.0 → 边缘 0.54）与轻微向心聚拢（消除缩小后的黑缝）
      const radialScale = (1 - 0.46 * smooth) * baseScale
      const pull = 1 - 0.1 * smooth
      const screenCenterX = cx + rawDx * pull
      const screenCenterY = cy + rawDy * pull

      const left = screenCenterX - inst.w / 2
      const top = screenCenterY - inst.h / 2

      const matchesCat = activeCat === 'all' || inst.reel.category === activeCat
      let opacity = isBrowse ? 1 - 0.68 * smooth : 0.48 - 0.28 * smooth
      if (isBrowse && !matchesCat) {
        opacity *= 0.24
      }
      const zIndex = Math.round(100 - 48 * smooth)

      el.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0px) scale(${radialScale.toFixed(4)})`
      el.style.opacity = opacity.toFixed(3)
      el.style.zIndex = String(zIndex)

      const scoreDist = matchesCat ? normDist : normDist + 2
      if (scoreDist < bestDist) {
        bestDist = scoreDist
        bestKey = inst.key
      }
    }

    if (bestKey !== centerKeyRef.current) {
      centerKeyRef.current = bestKey
      setCenterTileKey(bestKey)
    }
  }, [])

  const kickAnimation = useCallback(() => {
    if (rafRef.current !== null) return
    const tick = () => {
      const cur = panRef.current
      const tgt = targetPanRef.current
      const dx = tgt.x - cur.x
      const dy = tgt.y - cur.y

      if (Math.abs(dx) < 0.15 && Math.abs(dy) < 0.15 && !dragRef.current.active) {
        cur.x = tgt.x
        cur.y = tgt.y
        renderFrame()
        rafRef.current = null
        return
      }

      cur.x += dx * 0.13
      cur.y += dy * 0.13
      renderFrame()
      rafRef.current = window.requestAnimationFrame(tick)
    }
    rafRef.current = window.requestAnimationFrame(tick)
  }, [renderFrame])

  // 初始排版 & 窗口缩放 / 模式切换 / 分类切换时重绘
  useEffect(() => {
    renderFrame()
    const onResize = () => renderFrame()
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
    }
  }, [mode, category, composerExpanded, renderFrame])

  // 切换分类时，平滑移动镜头将该分类的首张代表作带到视口中央
  useEffect(() => {
    if (category === 'all') return
    const match = instancesRef.current.find((inst) => inst.reel.category === category)
    if (!match) return
    const dx = wrapDelta(match.wx - panRef.current.x, PERIOD_W)
    const dy = wrapDelta(match.wy - panRef.current.y, PERIOD_H)
    targetPanRef.current = {
      x: panRef.current.x + dx,
      y: panRef.current.y + dy,
    }
    kickAnimation()
  }, [category, kickAnimation])

  // 组件卸载时停止 rAF
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  // 全局鼠标滚轮驱动（核心体验：滚动鼠标滚轮直接平滑推动背景视频墙，且从欢迎卡态无缝切入探索态）
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null
      // 若光标位于侧边栏、用户二级菜单、可独立滚动的抽屉/模型列表或已溢出的输入框内，优先保留原容器交互
      if (target) {
        if (
          target.closest(
            '.as-rail, .as-user-menu, .as-mobile-sheet, .as-mobile-bar, .sh-direction-drawer, .sh-popover',
          )
        ) {
          return
        }
        const promptEl = target.closest('.sh-prompt-input') as HTMLTextAreaElement | null
        if (promptEl && promptEl.scrollHeight > promptEl.clientHeight + 2) {
          return
        }
        if (target.closest('.sh-composer') && composerExpandedRef.current && modeRef.current === 'browse') {
          return
        }
      }

      e.preventDefault()

      // 若处于欢迎卡 Focus 态或大输入框展开态，轻滚滚轮即切入全幅视频浏览态（对标 Pika）
      onWheelEngageRef.current()

      // 支持纵向滚轮、触控板双指 2D 滑动以及 Shift + 滚轮横向滑动
      const deltaX = e.shiftKey && Math.abs(e.deltaX) < 1 ? e.deltaY : e.deltaX
      const deltaY = e.shiftKey && Math.abs(e.deltaX) < 1 ? 0 : e.deltaY

      targetPanRef.current = {
        x: targetPanRef.current.x + deltaX * 1.15,
        y: targetPanRef.current.y + deltaY * 1.15,
      }
      kickAnimation()
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('wheel', onWheel)
    }
  }, [kickAnimation])

  // 键盘方向键微移画布（不聚焦输入框时）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) {
        return
      }
      const step = 220
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        onWheelEngageRef.current()
        targetPanRef.current.y += step
        kickAnimation()
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        onWheelEngageRef.current()
        targetPanRef.current.y -= step
        kickAnimation()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        onWheelEngageRef.current()
        targetPanRef.current.x += step
        kickAnimation()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        onWheelEngageRef.current()
        targetPanRef.current.x -= step
        kickAnimation()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [kickAnimation])

  // 指针拖拽画布（鼠标拖拽 / 移动端触摸滑动 + 惯性滑行）
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('button')) return
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      vx: 0,
      vy: 0,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d.active) return
    const dx = e.clientX - d.lastX
    const dy = e.clientY - d.lastY
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 6) {
      d.moved = true
      onWheelEngageRef.current()
    }
    if (d.moved) {
      targetPanRef.current = {
        x: targetPanRef.current.x - dx * 1.08,
        y: targetPanRef.current.y - dy * 1.08,
      }
      d.vx = -dx
      d.vy = -dy
      kickAnimation()
    }
    d.lastX = e.clientX
    d.lastY = e.clientY
  }

  const handlePointerUp = () => {
    const d = dragRef.current
    if (!d.active) return
    d.active = false
    if (d.moved) {
      // 松手释放微惯性滑行
      targetPanRef.current = {
        x: targetPanRef.current.x + d.vx * 5.5,
        y: targetPanRef.current.y + d.vy * 5.5,
      }
      kickAnimation()
      suppressClickRef.current = true
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 120)
    }
  }

  // 平滑居中某张卡片；若卡片已在焦点中心，则直接一键复制提示词
  const handleTileClick = (inst: TileInstance) => {
    if (suppressClickRef.current) return
    if (mode === 'focus') {
      onWheelEngage()
    }

    const dx = wrapDelta(inst.wx - panRef.current.x, PERIOD_W)
    const dy = wrapDelta(inst.wy - panRef.current.y, PERIOD_H)
    const distFromCenter = Math.hypot(dx, dy)

    if (mode === 'browse' && distFromCenter < 110) {
      // 已聚焦在中心：再点一下一键复制提示词
      onCopyPrompt(inst.reel)
      return
    }

    // 偏离中心：平滑推动镜头将该视频卡片带到视口焦点中心
    targetPanRef.current = {
      x: panRef.current.x + dx,
      y: panRef.current.y + dy,
    }
    setHoveredTileKey(inst.key)
    kickAnimation()
  }

  const activeTileKey = mode === 'browse' ? hoveredTileKey || centerTileKey : null

  return (
    <div
      ref={stageRef}
      className={`sh-bg-stage ${mode === 'browse' ? 'is-browse' : 'is-focus'}`}
      data-browsing={mode === 'browse' ? 'true' : 'false'}
      aria-label="可滚轮与拖拽探索的影视灵感画布"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        handlePointerUp()
        setHoveredTileKey(null)
      }}
    >
      <div className="sh-map-art">
        {instances.map((inst) => {
          const isActive = activeTileKey === inst.key
          const isCopied = copiedReelId === inst.reel.id
          const isCategoryMatch = category === 'all' || inst.reel.category === category

          return (
            <article
              key={inst.key}
              ref={(el) => {
                if (el) {
                  tileElMapRef.current.set(inst.key, el)
                } else {
                  tileElMapRef.current.delete(inst.key)
                }
              }}
              className={`sh-map-tile ${isActive ? 'is-active' : ''} ${!isCategoryMatch ? 'is-muted-cat' : ''}`}
              style={{ width: inst.w, height: inst.h }}
              onMouseEnter={() => {
                if (mode === 'browse') setHoveredTileKey(inst.key)
              }}
              onClick={() => handleTileClick(inst)}
            >
              <img
                src={inst.reel.image}
                alt={inst.reel.title}
                className={`sh-reel-img ${isActive ? 'is-living' : ''}`}
                loading="eager"
                decoding="async"
                draggable={false}
              />

              {/* 单卡片真实 <video> 播放槽位（与 Pika videoCount=1 策略一致） */}
              {isActive && inst.reel.videoSrc && (
                <video
                  src={inst.reel.videoSrc}
                  data-wall-clip="true"
                  className="sh-reel-video"
                  autoPlay
                  loop
                  playsInline
                  muted={muted}
                  preload="auto"
                />
              )}

              <div className="sh-reel-scrim" />

              {/* 顶部悬浮操作栏：做同款 + 一键复制提示词 | 时长 + 静音切换 */}
              <div className="sh-reel-top">
                <div className="sh-reel-action-group">
                  <button
                    type="button"
                    className="sh-remix-pill"
                    onClick={(e) => {
                      e.stopPropagation()
                      onRemix(inst.reel)
                    }}
                  >
                    做同款
                  </button>
                  <button
                    type="button"
                    className={`sh-copy-pill ${isCopied ? 'is-copied' : ''}`}
                    title="一键复制该镜头完整提示词"
                    aria-label={`复制 ${inst.reel.title} 的提示词`}
                    onClick={(e) => {
                      e.stopPropagation()
                      onCopyPrompt(inst.reel)
                    }}
                  >
                    {isCopied ? <Check size={12} strokeWidth={2.5} /> : <Copy size={12} strokeWidth={2} />}
                    <span>{isCopied ? '已复制' : '复制提示词'}</span>
                  </button>
                </div>

                <div className="sh-reel-meta-badges">
                  <span className="sh-reel-chip sh-tabular">{inst.reel.duration}</span>
                  {inst.reel.hasAudio && (
                    <button
                      type="button"
                      className="sh-reel-audio-btn"
                      aria-label={muted ? `开启 ${inst.reel.title} 声音` : `静音 ${inst.reel.title}`}
                      title={muted ? '开启声音预览' : '静音'}
                      onClick={(e) => {
                        e.stopPropagation()
                        setMuted((m) => !m)
                      }}
                    >
                      {muted ? <VolumeX size={12} strokeWidth={2} /> : <Volume2 size={12} strokeWidth={2} />}
                    </button>
                  )}
                </div>
              </div>

              {/* 底部信息 + 聚焦态提示词预览（点一下直接复制） */}
              <div className="sh-reel-foot">
                <span className="sh-reel-cat">{inst.reel.categoryLabel}</span>
                <span className="sh-reel-title">{inst.reel.title}</span>
                {isActive && (
                  <button
                    type="button"
                    className="sh-tile-prompt-preview"
                    title="点击一键复制提示词"
                    onClick={(e) => {
                      e.stopPropagation()
                      onCopyPrompt(inst.reel)
                    }}
                  >
                    <span className="sh-tile-prompt-text">{inst.reel.prompt}</span>
                    <span className="sh-tile-prompt-copy">
                      {isCopied ? '已复制' : '点击复制'}
                    </span>
                  </button>
                )}
              </div>

              {/* 聚焦卡片底部细微时间轴进度条，直观体现动态镜头的实时播放状态 */}
              {isActive && <span className="sh-reel-progress" aria-hidden="true" />}
            </article>
          )
        })}
      </div>

      {/* 影院明暗幕布与 35mm 颗粒 */}
      <div className={`sh-stage-veil ${mode === 'browse' ? 'is-browse' : 'is-focus'}`} />
      <div className="sh-film-grain" aria-hidden="true" />
    </div>
  )
}
