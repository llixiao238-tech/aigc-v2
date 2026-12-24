import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, Volume2, VolumeX } from 'lucide-react'
import ProgressiveImage from '../../components/ProgressiveImage'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import { HOME_LQIP_MAP } from './lqipMap.generated'
import { useVideoLoadSlot } from './videoLoadSlot'
import type { HomeComposerSeed, HomeHeroItem, HomeWaterfallItem } from './homeData'

/* ============================================================================
   1. Hero 精选作品行（左侧 16:9 主画幅 + 右侧严格等高参考图列）
   - 无标题、无分类、无冗余详情弹窗：左下角仅含可展开提示词 + 淡淡 `created by flow · 模型名`
   - 点击主视觉或右侧任意参考图直接将全套提示词、参考图与规格载入底部输入框
   ============================================================================ */

export function HomeHeroRow({
  item,
  justPicked,
  onPick,
}: {
  item: HomeHeroItem
  justPicked: boolean
  onPick: (seed: HomeComposerSeed, cardId: string) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [promptExpanded, setPromptExpanded] = useState(false)
  const [muted, setMuted] = useState(true)
  const [stageInView, setStageInView] = useState(Boolean(item.eager))
  const [videoReady, setVideoReady] = useState(false)
  /** 当前在大图区展示的参考素材 ID；null 表示大卡展示成品本身 */
  const [activeRefId, setActiveRefId] = useState<string | null>(null)

  const activeRef = activeRefId ? item.references.find((r) => r.id === activeRefId) ?? null : null
  const showingFinal = !activeRef

  // 仅当 Hero 大卡当前展示视频成品且处于视口内时申请下载槽位，离屏立刻暂停并释放连接
  const canLoadVideo = useVideoLoadSlot(
    showingFinal && item.mediaKind === 'video' && Boolean(item.videoSrc) && stageInView,
    videoReady,
    item.eager ? 0 : 1,
  )
  const shouldMountHeroVideo = canLoadVideo || (videoReady && stageInView)

  useEffect(() => {
    if (!showingFinal || item.mediaKind !== 'video' || !item.videoSrc) {
      setVideoReady(false)
      return
    }
    const el = stageRef.current
    if (!el) return

    const playIo = new IntersectionObserver(
      ([entry]) => {
        const visible = entry.isIntersecting
        setStageInView(visible)
        const vid = videoRef.current
        if (!vid) return
        if (visible) {
          vid.play().catch(() => {})
        } else {
          vid.pause()
        }
      },
      { rootMargin: '360px 0px', threshold: 0.02 },
    )
    playIo.observe(el)
    return () => {
      playIo.disconnect()
    }
  }, [showingFinal, item.mediaKind, item.videoSrc])

  useEffect(() => {
    const vid = videoRef.current
    if (!vid) return
    if (shouldMountHeroVideo && stageInView) {
      vid.play().catch(() => {})
    }
  }, [shouldMountHeroVideo, stageInView])

  // 右栏展示列表：若正在查看某参考素材，则将「成品」固定置于右栏顶部，其余参考依次顺排
  const rightColumnSlots: Array<{
    key: string
    url: string
    name: string
    isFinalSlot: boolean
    refId: string | null
  }> = showingFinal
    ? item.references.map((ref) => ({
        key: ref.id,
        url: ref.url,
        name: ref.name,
        isFinalSlot: false,
        refId: ref.id,
      }))
    : [
        {
          key: `${item.id}-final-top`,
          url: item.image,
          name: '返回成品',
          isFinalSlot: true,
          refId: null,
        },
        ...item.references
          .filter((r) => r.id !== activeRefId)
          .map((ref) => ({
            key: ref.id,
            url: ref.url,
            name: ref.name,
            isFinalSlot: false,
            refId: ref.id,
          })),
      ]

  const emitPick = useCallback(() => {
    onPick(
      {
        prompt: item.prompt,
        modelId: item.modelId,
        ratio: item.ratio,
        resolution: item.resolution,
        durationSec: item.durationSec ?? 5,
        audioOn: item.audioOn ?? true,
        userRefs: item.references,
        agentRefIds: item.agentRefIds,
      },
      item.id,
    )
  }, [item, onPick])

  return (
    <section
      className={`fh-hero-row fh-breath-item ${justPicked ? 'is-picked' : ''}`}
      data-breath-item="hero"
      data-breath-col="0"
      aria-label={`精选作品 · ${item.modelDisplay}`}
    >
      {/* 左侧 16:9 主画幅 */}
      <div
        ref={stageRef}
        className={`fh-hero-stage ${promptExpanded ? 'is-prompt-expanded' : ''}`}
        onMouseLeave={() => setPromptExpanded(false)}
      >
        <button
          type="button"
          className="fh-hero-hitarea"
          aria-label={`载入作品配方 · ${item.modelDisplay}`}
          onClick={emitPick}
        />
        {showingFinal ? (
          item.mediaKind === 'video' && item.videoSrc ? (
            <>
              <ProgressiveImage
                key={`${item.id}-stage-poster`}
                className="fh-hero-media fh-hero-stage-swap"
                src={item.image}
                lqip={HOME_LQIP_MAP[item.image]}
                priority={Boolean(item.eager)}
                alt=""
              />
              <video
                key={`${item.id}-stage-video`}
                ref={videoRef}
                className={`fh-hero-media fh-video-overlay ${videoReady ? 'is-ready' : ''}`}
                src={shouldMountHeroVideo ? resolveMediaUrl(item.videoSrc) : undefined}
                poster={resolveMediaUrl(item.image)}
                muted={muted}
                loop
                playsInline
                preload={shouldMountHeroVideo ? 'auto' : 'none'}
                onCanPlay={() => setVideoReady(true)}
                onLoadedData={() => setVideoReady(true)}
              />
            </>
          ) : (
            <ProgressiveImage
              key={`${item.id}-stage-final`}
              className="fh-hero-media fh-hero-stage-swap"
              src={item.image}
              lqip={HOME_LQIP_MAP[item.image]}
              priority={Boolean(item.eager)}
              alt=""
            />
          )
        ) : (
          <ProgressiveImage
            key={`ref-stage-${activeRef.id}`}
            className="fh-hero-media fh-hero-stage-swap"
            src={activeRef.url}
            lqip={HOME_LQIP_MAP[activeRef.url]}
            priority
            alt={activeRef.name}
          />
        )}

        <div className="fh-hero-scrim" aria-hidden="true" />

        {/* 当前大卡展示参考素材时的极淡左上角标识（点右侧顶部成品缩略图即切回成品） */}
        {activeRef && (
          <span className="fh-hero-ref-badge">参考 · {activeRef.name}</span>
        )}

        {/* 视频类右上角极克制静音开关（仅展示视频成品时悬停浮现） */}
        {showingFinal && item.mediaKind === 'video' && item.videoSrc && (
          <button
            type="button"
            className="fh-hero-audio-btn"
            aria-label={muted ? '开启声音' : '静音'}
            title={muted ? '开启声音' : '静音'}
            onClick={(e) => {
              e.stopPropagation()
              setMuted((prev) => !prev)
            }}
          >
            {muted ? <VolumeX size={13} strokeWidth={1.9} /> : <Volume2 size={13} strokeWidth={1.9} />}
          </button>
        )}

        {/* 左下角：无框透明阴影提示词（展开/收起按钮置其右侧）+ 淡淡 credit 小字 */}
        <div className="fh-hero-overlay">
          <button
            type="button"
            className={`fh-hero-prompt-box ${promptExpanded ? 'is-expanded' : ''}`}
            onClick={(e) => {
              e.stopPropagation()
              setPromptExpanded((v) => !v)
            }}
            aria-expanded={promptExpanded}
          >
            <span className="fh-hero-prompt-text">{item.prompt}</span>
            <span className="fh-hero-prompt-toggle">
              <span>{promptExpanded ? '收起' : '展开'}</span>
              <ChevronDown size={12} strokeWidth={2} className="fh-hero-prompt-caret" />
            </span>
          </button>

          <span className="fh-card-credit">created by flow · {item.modelDisplay}</span>
        </div>
      </div>

      {/* 右侧与 16:9 主画幅严格等高的参考素材列（点击任一参考切换至大卡预览，成品固定移至右栏顶部） */}
      <div className="fh-hero-refs-col">
        <div className="fh-hero-refs-stack">
          {rightColumnSlots.map((slot) => (
            <button
              key={slot.key}
              type="button"
              className={`fh-hero-ref-tile ${slot.isFinalSlot ? 'is-final-slot' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                setActiveRefId(slot.isFinalSlot ? null : slot.refId)
              }}
              title={slot.isFinalSlot ? '点击切回 16:9 成品' : `点击大图查看参考：${slot.name}`}
              aria-label={slot.isFinalSlot ? '切回成品预览' : `大图查看参考：${slot.name}`}
            >
              <ProgressiveImage
                className="fh-hero-ref-media"
                src={slot.isFinalSlot ? item.image : slot.url}
                lqip={HOME_LQIP_MAP[slot.isFinalSlot ? item.image : slot.url]}
                priority={Boolean(item.eager)}
                alt=""
              />
              {slot.isFinalSlot && <span className="fh-hero-slot-pill">成品</span>}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ============================================================================
   比例解析工具（确保 9:16 / 3:4 / 1:1 / 4:3 / 16:9 / 21:9 全部按真实比例完整呈现）
   ============================================================================ */

function parseRatioNumber(ratio: string): number {
  const m = String(ratio || '').trim().match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/)
  if (!m) return 16 / 9
  const w = Number(m[1])
  const h = Number(m[2])
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return 16 / 9
  return w / h
}

function toCssAspectRatio(ratio: string): string {
  const m = String(ratio || '').trim().match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/)
  if (!m) return '16 / 9'
  return `${m[1]} / ${m[2]}`
}

function getMasonryColCount(): number {
  if (typeof window === 'undefined') return 3
  if (window.innerWidth <= 720) return 1
  if (window.innerWidth <= 1024) return 2
  return 3
}

/* ============================================================================
   2A. 瀑布流编辑类卡片：悬停实时垂直分隔线（Before / After Split）
   - 支持双图与同步双视频分屏（原片 ↔ 编辑成品同帧实时同步播放）
   - rAF 阻尼插值直接驱动 CSS 变量 --split，悬停 0 重渲染、丝滑跟手
   ============================================================================ */

function EditSplitCard({
  item,
  aspectRatio,
  flexGrow,
  colIndex,
  justPicked,
  onPick,
}: {
  item: HomeWaterfallItem
  aspectRatio: string
  flexGrow: number
  colIndex: number
  justPicked: boolean
  onPick: () => void
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const beforeVidRef = useRef<HTMLVideoElement>(null)
  const afterVidRef = useRef<HTMLVideoElement>(null)
  const inViewRef = useRef(false)
  const rafRef = useRef<number | null>(null)
  const currentSplitRef = useRef(0)
  const targetSplitRef = useRef(0)
  const currentSplitYRef = useRef(0.5)
  const targetSplitYRef = useRef(0.5)
  const [active, setActive] = useState(false)
  const [nearView, setNearView] = useState(false)
  const [loadBefore, setLoadBefore] = useState(false)
  const [afterReady, setAfterReady] = useState(false)
  const [beforeReady, setBeforeReady] = useState(false)

  const hasDualVideo = Boolean(item.beforeVideoSrc && item.afterVideoSrc)
  // 成片走全局并发槽位保证视口秒播；beforeVideoSrc 仅在用户真正悬停/分屏时按需加载，节省 50% 带宽
  const canLoadAfter = useVideoLoadSlot(hasDualVideo && nearView, afterReady, 2)
  const shouldMountAfter = canLoadAfter || (afterReady && nearView)
  const shouldLoadBefore = nearView && (active || loadBefore)

  const runLerp = useCallback(() => {
    const el = cardRef.current
    if (!el) {
      rafRef.current = null
      return
    }
    const diffX = targetSplitRef.current - currentSplitRef.current
    const diffY = targetSplitYRef.current - currentSplitYRef.current
    if (Math.abs(diffX) < 0.0018 && Math.abs(diffY) < 0.0018) {
      currentSplitRef.current = targetSplitRef.current
      currentSplitYRef.current = targetSplitYRef.current
      el.style.setProperty('--split', `${(currentSplitRef.current * 100).toFixed(2)}%`)
      el.style.setProperty('--split-y', `${(currentSplitYRef.current * 100).toFixed(2)}%`)
      rafRef.current = null
      return
    }
    currentSplitRef.current += diffX * 0.24
    currentSplitYRef.current += diffY * 0.2
    el.style.setProperty('--split', `${(currentSplitRef.current * 100).toFixed(2)}%`)
    el.style.setProperty('--split-y', `${(currentSplitYRef.current * 100).toFixed(2)}%`)
    rafRef.current = window.requestAnimationFrame(runLerp)
  }, [])

  const kickSplit = useCallback(
    (nextTargetX: number, nextTargetY?: number) => {
      targetSplitRef.current = Math.max(0, Math.min(1, nextTargetX))
      if (typeof nextTargetY === 'number') {
        targetSplitYRef.current = Math.max(0.12, Math.min(0.88, nextTargetY))
      }
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(runLerp)
      }
    },
    [runLerp],
  )

  const alignBeforeToAfter = useCallback((bv: HTMLVideoElement, av: HTMLVideoElement) => {
    const maxBefore = Number.isFinite(bv.duration) && bv.duration > 0.1
      ? Math.max(0, bv.duration - 0.04)
      : av.currentTime
    const target = Math.max(0, Math.min(av.currentTime, maxBefore))
    try {
      bv.currentTime = target
    } catch {
      // 忽略未就绪状态
    }
  }, [])

  const syncVideosForSplit = useCallback(() => {
    const bv = beforeVidRef.current
    const av = afterVidRef.current
    if (!bv || !av) return
    if (bv.readyState >= 1 && av.readyState >= 1 && Math.abs(bv.currentTime - av.currentTime) > 0.12) {
      alignBeforeToAfter(bv, av)
    }
    bv.playbackRate = 1
    av.play().catch(() => {})
    bv.play().catch(() => {})
  }, [alignBeforeToAfter])

  // 在视口内（含预缓冲边距）持续双视频同帧同步播放，离屏同时暂停
  useEffect(() => {
    if (!hasDualVideo) return
    const el = cardRef.current
    const afterV = afterVidRef.current
    const beforeV = beforeVidRef.current
    if (!el || !afterV || !beforeV) return

    const startBoth = () => {
      if (!inViewRef.current) return
      syncVideosForSplit()
    }

    const handleEnded = () => {
      if (!inViewRef.current) return
      try {
        afterV.currentTime = 0
        beforeV.currentTime = 0
      } catch {
        // 忽略未就绪状态
      }
      beforeV.playbackRate = 1
      afterV.play().catch(() => {})
      beforeV.play().catch(() => {})
    }

    const handleReady = () => {
      if (!inViewRef.current) return
      if (beforeV.readyState >= 1 && afterV.readyState >= 1 && Math.abs(beforeV.currentTime - afterV.currentTime) > 0.12) {
        alignBeforeToAfter(beforeV, afterV)
      }
      afterV.play().catch(() => {})
      beforeV.play().catch(() => {})
    }

    afterV.addEventListener('ended', handleEnded)
    afterV.addEventListener('loadeddata', handleReady)
    afterV.addEventListener('canplay', handleReady)
    beforeV.addEventListener('loadeddata', handleReady)
    beforeV.addEventListener('canplay', handleReady)

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          inViewRef.current = true
          setNearView(true)
          startBoth()
        } else {
          inViewRef.current = false
          setNearView(false)
          beforeV.playbackRate = 1
          afterV.pause()
          beforeV.pause()
        }
      },
      { rootMargin: '320px 0px', threshold: 0.02 },
    )
    io.observe(el)

    const syncTimer = window.setInterval(() => {
      if (!inViewRef.current) return
      if (afterV.paused && afterV.readyState >= 2) {
        afterV.play().catch(() => {})
      }
      if (beforeV.paused && beforeV.readyState >= 2) {
        alignBeforeToAfter(beforeV, afterV)
        beforeV.play().catch(() => {})
        return
      }
      if (!afterV.paused && !beforeV.paused && !beforeV.seeking && beforeV.readyState >= 2) {
        const drift = afterV.currentTime - beforeV.currentTime
        if (Math.abs(drift) > 0.22) {
          alignBeforeToAfter(beforeV, afterV)
          beforeV.playbackRate = 1
        } else if (Math.abs(drift) > 0.05) {
          beforeV.playbackRate = drift > 0 ? 1.06 : 0.94
        } else if (beforeV.playbackRate !== 1) {
          beforeV.playbackRate = 1
        }
      }
    }, 250)

    return () => {
      io.disconnect()
      window.clearInterval(syncTimer)
      afterV.removeEventListener('ended', handleEnded)
      afterV.removeEventListener('loadeddata', handleReady)
      afterV.removeEventListener('canplay', handleReady)
      beforeV.removeEventListener('loadeddata', handleReady)
      beforeV.removeEventListener('canplay', handleReady)
      beforeV.playbackRate = 1
    }
  }, [hasDualVideo, alignBeforeToAfter, syncVideosForSplit])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / Math.max(1, rect.width)
    const ratioY = (e.clientY - rect.top) / Math.max(1, rect.height)
    currentSplitRef.current = Math.max(0.08, Math.min(0.92, ratio))
    currentSplitYRef.current = Math.max(0.12, Math.min(0.88, ratioY))
    cardRef.current?.style.setProperty('--split', `${(currentSplitRef.current * 100).toFixed(2)}%`)
    cardRef.current?.style.setProperty('--split-y', `${(currentSplitYRef.current * 100).toFixed(2)}%`)
    setActive(true)
    if (hasDualVideo) {
      setLoadBefore(true)
      syncVideosForSplit()
    }
    kickSplit(Math.max(0.06, Math.min(0.94, ratio)), Math.max(0.12, Math.min(0.88, ratioY)))
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / Math.max(1, rect.width)
    const ratioY = (e.clientY - rect.top) / Math.max(1, rect.height)
    kickSplit(Math.max(0.05, Math.min(0.95, ratio)), Math.max(0.12, Math.min(0.88, ratioY)))
  }

  const handlePointerLeave = () => {
    setActive(false)
    kickSplit(0, 0.5)
  }

  return (
    <div
      ref={cardRef}
      role="button"
      tabIndex={0}
      className={`fh-wf-card fh-breath-item is-edit ${active ? 'is-splitting' : ''} ${justPicked ? 'is-picked' : ''}`}
      data-breath-item="card"
      data-breath-col={String(colIndex)}
      style={{ aspectRatio, flexGrow, ['--split' as string]: '0%', ['--split-y' as string]: '50%' }}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={onPick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onPick()
        }
      }}
    >
      {/* 底层：编辑后的最终成片 */}
      <div className="fh-wf-layer">
        {hasDualVideo ? (
          <>
            <ProgressiveImage
              className="fh-wf-media"
              src={item.afterImage || ''}
              lqip={item.afterImage ? HOME_LQIP_MAP[item.afterImage] : undefined}
              alt=""
            />
            <video
              ref={afterVidRef}
              className={`fh-wf-media fh-video-overlay ${afterReady ? 'is-ready' : ''}`}
              src={shouldMountAfter ? resolveMediaUrl(item.afterVideoSrc!) : undefined}
              poster={item.afterImage ? resolveMediaUrl(item.afterImage) : undefined}
              muted
              loop={false}
              playsInline
              preload={shouldMountAfter ? 'auto' : 'none'}
              onCanPlay={() => setAfterReady(true)}
              onLoadedData={() => setAfterReady(true)}
            />
          </>
        ) : (
          <ProgressiveImage
            className="fh-wf-media"
            src={item.afterImage || ''}
            lqip={item.afterImage ? HOME_LQIP_MAP[item.afterImage] : undefined}
            alt=""
          />
        )}
      </div>

      {/* 顶层（左侧裁切显示）：编辑前原底图 / 原视频 */}
      <div className="fh-wf-before-clip" aria-hidden="true">
        {hasDualVideo ? (
          <>
            <ProgressiveImage
              className="fh-wf-media"
              src={item.beforeImage || ''}
              lqip={item.beforeImage ? HOME_LQIP_MAP[item.beforeImage] : undefined}
              alt=""
            />
            <video
              ref={beforeVidRef}
              className={`fh-wf-media fh-video-overlay ${beforeReady ? 'is-ready' : ''}`}
              src={shouldLoadBefore ? resolveMediaUrl(item.beforeVideoSrc!) : undefined}
              poster={item.beforeImage ? resolveMediaUrl(item.beforeImage) : undefined}
              muted
              loop={false}
              playsInline
              preload={shouldLoadBefore ? 'auto' : 'none'}
              onCanPlay={() => setBeforeReady(true)}
              onLoadedData={() => setBeforeReady(true)}
            />
          </>
        ) : (
          <ProgressiveImage
            className="fh-wf-media"
            src={item.beforeImage || ''}
            lqip={item.beforeImage ? HOME_LQIP_MAP[item.beforeImage] : undefined}
            alt=""
          />
        )}
      </div>

      {/* 高精度科技感微光扫描边界（无左右箭头：柔光光幕 + 激光微纹 + 渐变光刃 + 扫描光脉冲 + 随动光核 + 顶底端标） */}
      <div className="fh-split-divider" aria-hidden="true">
        <span className="fh-scan-aura" />
        <span className="fh-scan-grid" />
        <span className="fh-scan-core" />
        <span className="fh-scan-pulse" />
        <span className="fh-scan-node" />
        <span className="fh-scan-cap is-top" />
        <span className="fh-scan-cap is-bottom" />
      </div>

      {/* 极克制暗场托底 + 左下角淡淡小字 */}
      <div className="fh-wf-scrim" aria-hidden="true" />
      <span className="fh-card-credit fh-wf-credit">created by flow · {item.modelDisplay}</span>
    </div>
  )
}

/* ============================================================================
   2B. 瀑布流生成类卡片：悬停 Horizontal Scrub Strip（横向分段扫览参考图与成片）
   - 静态默认展示最终成品；鼠标横向划过平滑切换「参考 1 → 参考 2 → … → 成片」
   - 底部极细分段白线即时反馈扫览进度
   ============================================================================ */

function GenerateScrubCard({
  item,
  aspectRatio,
  flexGrow,
  colIndex,
  justPicked,
  onPick,
}: {
  item: HomeWaterfallItem
  aspectRatio: string
  flexGrow: number
  colIndex: number
  justPicked: boolean
  onPick: () => void
}) {
  const frames = item.scrubFrames && item.scrubFrames.length > 0
    ? item.scrubFrames
    : [{ url: item.image || '', tag: '成片', isFinal: true }]
  const finalIdx = frames.length - 1

  const cardRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [inView, setInView] = useState(false)
  const [hovering, setHovering] = useState(false)
  const [hasHovered, setHasHovered] = useState(false)
  const [videoReady, setVideoReady] = useState(false)
  const [activeIdx, setActiveIdx] = useState(finalIdx)

  const showingFinal = !hovering || activeIdx === finalIdx
  const canLoadVideo = useVideoLoadSlot(Boolean(item.videoSrc) && inView && showingFinal, videoReady, 2)
  const shouldMountVideo = canLoadVideo || (videoReady && inView)

  // 严格视口调度：进入视口才申请下载槽位播放，离屏立刻暂停并让出 HTTP/1.1 连接给当前屏幕卡片
  useEffect(() => {
    if (!item.videoSrc) return
    const el = cardRef.current
    if (!el) return
    const playIo = new IntersectionObserver(
      ([entry]) => {
        const visible = entry.isIntersecting
        setInView(visible)
      },
      { rootMargin: '320px 0px', threshold: 0.02 },
    )
    playIo.observe(el)
    return () => {
      playIo.disconnect()
    }
  }, [item.videoSrc])

  // 视频成品仅在视口内且获得槽位时顺滑播放
  useEffect(() => {
    const vid = videoRef.current
    if (!vid || !item.videoSrc) return
    if (inView && showingFinal && shouldMountVideo) {
      vid.play().catch(() => {})
    } else {
      vid.pause()
    }
  }, [inView, showingFinal, shouldMountVideo, item.videoSrc])

  const updateIndexFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(0.9999, (e.clientX - rect.left) / Math.max(1, rect.width)))
    const idx = Math.floor(ratio * frames.length)
    if (idx !== activeIdx) setActiveIdx(idx)
  }

  return (
    <div
      ref={cardRef}
      role="button"
      tabIndex={0}
      className={`fh-wf-card fh-breath-item is-generate ${hovering ? 'is-scrubbing' : ''} ${justPicked ? 'is-picked' : ''}`}
      data-breath-item="card"
      data-breath-col={String(colIndex)}
      style={{ aspectRatio, flexGrow }}
      onPointerEnter={(e) => {
        setHasHovered(true)
        setHovering(true)
        updateIndexFromPointer(e)
      }}
      onFocus={() => setHasHovered(true)}
      onPointerMove={updateIndexFromPointer}
      onPointerLeave={() => {
        setHovering(false)
        setActiveIdx(finalIdx)
      }}
      onClick={onPick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onPick()
        }
      }}
    >
      {/* 首次仅挂载成品帧减少 5 倍并发请求；悬停/聚焦后懒挂载全部扫览帧，仍保持 GPU 瞬时切帧 */}
      <div className="fh-wf-layer">
        {frames.map((frame, idx) => {
          const isFinal = idx === finalIdx
          if (!hasHovered && !isFinal) return null
          const isCurrent = hovering ? idx === activeIdx : isFinal
          const isVideoFinal = Boolean(frame.isFinal && item.videoSrc)
          return (
            <div
              key={`${item.id}-f-${idx}`}
              className={`fh-scrub-frame ${isCurrent ? 'is-visible' : ''}`}
            >
              {isVideoFinal ? (
                <>
                  <ProgressiveImage
                    className="fh-wf-media"
                    src={frame.url}
                    lqip={HOME_LQIP_MAP[frame.url]}
                    alt=""
                  />
                  <video
                    ref={videoRef}
                    className={`fh-wf-media fh-video-overlay ${videoReady ? 'is-ready' : ''}`}
                    src={shouldMountVideo ? resolveMediaUrl(item.videoSrc!) : undefined}
                    poster={resolveMediaUrl(frame.url)}
                    muted
                    loop
                    playsInline
                    preload={shouldMountVideo ? 'auto' : 'none'}
                    onCanPlay={() => setVideoReady(true)}
                    onLoadedData={() => setVideoReady(true)}
                  />
                </>
              ) : (
                <ProgressiveImage
                  className="fh-wf-media"
                  src={frame.url}
                  lqip={HOME_LQIP_MAP[frame.url]}
                  priority={hasHovered && !isFinal}
                  alt=""
                />
              )}
            </div>
          )
        })}
      </div>

      <div className="fh-wf-scrim" aria-hidden="true" />
      <span className="fh-card-credit fh-wf-credit">created by flow · {item.modelDisplay}</span>

      {/* Horizontal Scrub Strip 极细纯白分段指示条 */}
      {frames.length > 1 && (
        <div className="fh-scrub-strip" aria-hidden="true">
          {frames.map((_, idx) => (
            <span
              key={idx}
              className={`fh-scrub-seg ${idx === activeIdx ? 'is-active' : idx < activeIdx ? 'is-past' : ''}`}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/* ============================================================================
   3. 瀑布流区块容器（紧缝 10px · 多比例齐底均衡 Masonry）
   ============================================================================ */

interface BalancedMasonryCard {
  item: HomeWaterfallItem
  aspectRatio: string
  flexGrow: number
}

function distributeBalancedColumns(items: HomeWaterfallItem[], colCount: number): BalancedMasonryCard[][] {
  if (colCount <= 1) {
    return [
      items.map((item) => {
        const nat = parseRatioNumber(item.ratio)
        return {
          item,
          aspectRatio: toCssAspectRatio(item.ratio),
          flexGrow: Math.max(100, Math.round((1 / nat) * 1000)),
        }
      }),
    ]
  }

  const GAP_UNIT = 0.024
  const colHeight = (col: HomeWaterfallItem[]) =>
    col.reduce((sum, it) => sum + 1 / parseRatioNumber(it.ratio), 0) + Math.max(0, col.length - 1) * GAP_UNIT

  const cols: HomeWaterfallItem[][] = Array.from({ length: colCount }, () => [])
  for (const item of items) {
    let minIdx = 0
    let minH = colHeight(cols[0])
    for (let c = 1; c < colCount; c += 1) {
      const h = colHeight(cols[c])
      if (h < minH) {
        minH = h
        minIdx = c
      }
    }
    cols[minIdx].push(item)
  }

  // 局部最优均衡：单卡移动 + 跨列交换，最大限度压平列高差
  for (let pass = 0; pass < 40; pass += 1) {
    let improved = false
    const hs = cols.map(colHeight)
    let curDiff = Math.max(...hs) - Math.min(...hs)

    for (let c1 = 0; c1 < colCount && !improved; c1 += 1) {
      if (cols[c1].length <= 1) continue
      for (let i1 = 0; i1 < cols[c1].length && !improved; i1 += 1) {
        for (let c2 = 0; c2 < colCount && !improved; c2 += 1) {
          if (c1 === c2) continue
          const [moved] = cols[c1].splice(i1, 1)
          cols[c2].push(moved)
          const nh = cols.map(colHeight)
          const nextDiff = Math.max(...nh) - Math.min(...nh)
          if (nextDiff < curDiff - 1e-6) {
            curDiff = nextDiff
            improved = true
          } else {
            cols[c2].pop()
            cols[c1].splice(i1, 0, moved)
          }
        }
      }
    }

    if (improved) continue

    for (let c1 = 0; c1 < colCount && !improved; c1 += 1) {
      for (let c2 = c1 + 1; c2 < colCount && !improved; c2 += 1) {
        for (let i1 = 0; i1 < cols[c1].length && !improved; i1 += 1) {
          for (let i2 = 0; i2 < cols[c2].length && !improved; i2 += 1) {
            const tmp = cols[c1][i1]
            cols[c1][i1] = cols[c2][i2]
            cols[c2][i2] = tmp
            const nh = cols.map(colHeight)
            const nextDiff = Math.max(...nh) - Math.min(...nh)
            if (nextDiff < curDiff - 1e-6) {
              curDiff = nextDiff
              improved = true
            } else {
              cols[c2][i2] = cols[c1][i1]
              cols[c1][i1] = tmp
            }
          }
        }
      }
    }

    if (!improved) break
  }

  const finalHeights = cols.map(colHeight)
  const maxH = Math.max(...finalHeights)

  return cols.map((col) => {
    const cardNat = col.reduce((sum, it) => sum + 1 / parseRatioNumber(it.ratio), 0)
    const cardTarget = Math.max(0.2, maxH - Math.max(0, col.length - 1) * GAP_UNIT)
    const scale = Math.max(0.86, Math.min(1.0, cardNat / cardTarget))
    return col.map((item) => {
      const nat = parseRatioNumber(item.ratio)
      return {
        item,
        aspectRatio: (nat * scale).toFixed(4),
        flexGrow: Math.max(100, Math.round((1 / nat) * 1000)),
      }
    })
  })
}

export function HomeWaterfallBlock({
  items,
  pickedCardId,
  onPick,
}: {
  items: HomeWaterfallItem[]
  pickedCardId: string | null
  onPick: (seed: HomeComposerSeed, cardId: string) => void
}) {
  const [colCount, setColCount] = useState<number>(() => getMasonryColCount())

  useEffect(() => {
    const onResize = () => {
      const next = getMasonryColCount()
      setColCount((prev) => (prev === next ? prev : next))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const columns = distributeBalancedColumns(items, colCount)

  return (
    <section className="fh-wf-masonry" aria-label="灵感作品瀑布流">
      {columns.map((colCards, colIdx) => (
        <div key={colIdx} className="fh-wf-col">
          {colCards.map(({ item, aspectRatio, flexGrow }) => {
            const handlePick = () =>
              onPick(
                {
                  prompt: item.prompt,
                  modelId: item.modelId,
                  ratio: item.ratio,
                  resolution: item.resolution,
                  durationSec: item.durationSec ?? 5,
                  audioOn: item.audioOn ?? true,
                  userRefs: item.userRefs,
                  agentRefIds: item.agentRefIds,
                },
                item.id,
              )
            const isPicked = pickedCardId === item.id
            return item.mode === 'edit' ? (
              <EditSplitCard
                key={item.id}
                item={item}
                aspectRatio={aspectRatio}
                flexGrow={flexGrow}
                colIndex={colIdx}
                justPicked={isPicked}
                onPick={handlePick}
              />
            ) : (
              <GenerateScrubCard
                key={item.id}
                item={item}
                aspectRatio={aspectRatio}
                flexGrow={flexGrow}
                colIndex={colIdx}
                justPicked={isPicked}
                onPick={handlePick}
              />
            )
          })}
        </div>
      ))}
    </section>
  )
}
