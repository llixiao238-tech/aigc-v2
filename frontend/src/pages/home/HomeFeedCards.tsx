import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, Volume2, VolumeX } from 'lucide-react'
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
  /** 当前在大图区展示的参考素材 ID；null 表示大卡展示成品本身 */
  const [activeRefId, setActiveRefId] = useState<string | null>(null)

  const activeRef = activeRefId ? item.references.find((r) => r.id === activeRefId) ?? null : null
  const showingFinal = !activeRef

  // 仅当 Hero 大卡当前展示视频成品且进入视口时静音流畅播放，离屏或切看参考图即暂停
  useEffect(() => {
    if (!showingFinal || item.mediaKind !== 'video' || !item.videoSrc) return
    const el = stageRef.current
    const vid = videoRef.current
    if (!el || !vid) return

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          vid.play().catch(() => {})
        } else {
          vid.pause()
        }
      },
      { threshold: 0.25 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [showingFinal, item.mediaKind, item.videoSrc])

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
        role="button"
        tabIndex={0}
        className={`fh-hero-stage ${promptExpanded ? 'is-prompt-expanded' : ''}`}
        onClick={emitPick}
        onMouseLeave={() => setPromptExpanded(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            emitPick()
          }
        }}
      >
        {showingFinal ? (
          item.mediaKind === 'video' && item.videoSrc ? (
            <video
              key={`${item.id}-stage-video`}
              ref={videoRef}
              className="fh-hero-media fh-hero-stage-swap"
              src={item.videoSrc}
              poster={item.image}
              muted={muted}
              loop
              playsInline
              preload="metadata"
            />
          ) : (
            <img
              key={`${item.id}-stage-final`}
              className="fh-hero-media fh-hero-stage-swap"
              src={item.image}
              alt=""
              loading="eager"
              decoding="async"
              draggable={false}
            />
          )
        ) : (
          <img
            key={`ref-stage-${activeRef.id}`}
            className="fh-hero-media fh-hero-stage-swap"
            src={activeRef.url}
            alt={activeRef.name}
            loading="eager"
            decoding="async"
            draggable={false}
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
          <div
            className={`fh-hero-prompt-box ${promptExpanded ? 'is-expanded' : ''}`}
            onClick={(e) => {
              e.stopPropagation()
              setPromptExpanded((v) => !v)
            }}
            role="button"
            tabIndex={0}
            aria-expanded={promptExpanded}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                e.stopPropagation()
                setPromptExpanded((v) => !v)
              }
            }}
          >
            <p className="fh-hero-prompt-text">{item.prompt}</p>
            <span className="fh-hero-prompt-toggle">
              <span>{promptExpanded ? '收起' : '展开'}</span>
              <ChevronDown size={12} strokeWidth={2} className="fh-hero-prompt-caret" />
            </span>
          </div>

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
              {slot.isFinalSlot && item.mediaKind === 'video' && item.videoSrc ? (
                <video
                  className="fh-hero-ref-media"
                  src={item.videoSrc}
                  poster={item.image}
                  muted
                  loop
                  autoPlay
                  playsInline
                  preload="metadata"
                />
              ) : (
                <img
                  className="fh-hero-ref-media"
                  src={slot.url}
                  alt=""
                  loading={item.eager ? 'eager' : 'lazy'}
                  decoding="async"
                  draggable={false}
                />
              )}
              {slot.isFinalSlot && <span className="fh-hero-slot-pill">成品</span>}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ============================================================================
   2A. 瀑布流编辑类卡片：悬停实时垂直分隔线（Before / After Split）
   - 支持双图与同步双视频分屏（原片 ↔ 编辑成品同帧对照）
   - rAF 阻尼插值直接驱动 CSS 变量 --split，悬停 0 重渲染、丝滑跟手
   ============================================================================ */

function EditSplitCard({
  item,
  colIndex,
  justPicked,
  onPick,
}: {
  item: HomeWaterfallItem
  colIndex: number
  justPicked: boolean
  onPick: () => void
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const beforeVidRef = useRef<HTMLVideoElement>(null)
  const afterVidRef = useRef<HTMLVideoElement>(null)
  const rafRef = useRef<number | null>(null)
  const currentSplitRef = useRef(0)
  const targetSplitRef = useRef(0)
  const currentSplitYRef = useRef(0.5)
  const targetSplitYRef = useRef(0.5)
  const [active, setActive] = useState(false)

  const hasDualVideo = Boolean(item.beforeVideoSrc && item.afterVideoSrc)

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

  // 视频类卡片在视口内轻静播成品；悬停分屏时同步两侧时间轴
  useEffect(() => {
    if (!hasDualVideo) return
    const el = cardRef.current
    const afterV = afterVidRef.current
    if (!el || !afterV) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          afterV.play().catch(() => {})
        } else {
          afterV.pause()
          beforeVidRef.current?.pause()
        }
      },
      { threshold: 0.2 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasDualVideo])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const syncVideosForSplit = () => {
    const bv = beforeVidRef.current
    const av = afterVidRef.current
    if (!bv || !av) return
    if (Math.abs(bv.currentTime - av.currentTime) > 0.08) {
      try {
        bv.currentTime = av.currentTime
      } catch {
        // 忽略未就绪状态
      }
    }
    bv.play().catch(() => {})
    av.play().catch(() => {})
  }

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / Math.max(1, rect.width)
    const ratioY = (e.clientY - rect.top) / Math.max(1, rect.height)
    currentSplitRef.current = Math.max(0.08, Math.min(0.92, ratio))
    currentSplitYRef.current = Math.max(0.12, Math.min(0.88, ratioY))
    cardRef.current?.style.setProperty('--split', `${(currentSplitRef.current * 100).toFixed(2)}%`)
    cardRef.current?.style.setProperty('--split-y', `${(currentSplitYRef.current * 100).toFixed(2)}%`)
    setActive(true)
    if (hasDualVideo) syncVideosForSplit()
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
    if (hasDualVideo) {
      beforeVidRef.current?.pause()
    }
  }

  return (
    <div
      ref={cardRef}
      role="button"
      tabIndex={0}
      className={`fh-wf-card fh-breath-item is-edit span-${item.span} ${active ? 'is-splitting' : ''} ${justPicked ? 'is-picked' : ''}`}
      data-breath-item="card"
      data-breath-col={String(colIndex)}
      style={{ ['--split' as string]: '0%', ['--split-y' as string]: '50%' }}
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
          <video
            ref={afterVidRef}
            className="fh-wf-media"
            src={item.afterVideoSrc}
            poster={item.afterImage}
            muted
            loop
            playsInline
            preload="metadata"
          />
        ) : (
          <img
            className="fh-wf-media"
            src={item.afterImage}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        )}
      </div>

      {/* 顶层（左侧裁切显示）：编辑前原底图 / 原视频 */}
      <div className="fh-wf-before-clip" aria-hidden="true">
        {hasDualVideo ? (
          <video
            ref={beforeVidRef}
            className="fh-wf-media"
            src={item.beforeVideoSrc}
            poster={item.beforeImage}
            muted
            loop
            playsInline
            preload="metadata"
          />
        ) : (
          <img
            className="fh-wf-media"
            src={item.beforeImage}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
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
  colIndex,
  justPicked,
  onPick,
}: {
  item: HomeWaterfallItem
  colIndex: number
  justPicked: boolean
  onPick: () => void
}) {
  const frames = item.scrubFrames && item.scrubFrames.length > 0
    ? item.scrubFrames
    : [{ url: item.image || '', tag: '成片', isFinal: true }]
  const finalIdx = frames.length - 1

  const videoRef = useRef<HTMLVideoElement>(null)
  const [hovering, setHovering] = useState(false)
  const [activeIdx, setActiveIdx] = useState(finalIdx)

  const showingFinal = !hovering || activeIdx === finalIdx

  // 视频成品在展示成片帧且悬停/入屏时顺滑播放
  useEffect(() => {
    const vid = videoRef.current
    if (!vid || !item.videoSrc) return
    if (showingFinal) {
      vid.play().catch(() => {})
    } else {
      vid.pause()
    }
  }, [showingFinal, item.videoSrc])

  const updateIndexFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(0.9999, (e.clientX - rect.left) / Math.max(1, rect.width)))
    const idx = Math.floor(ratio * frames.length)
    if (idx !== activeIdx) setActiveIdx(idx)
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={`fh-wf-card fh-breath-item is-generate span-${item.span} ${hovering ? 'is-scrubbing' : ''} ${justPicked ? 'is-picked' : ''}`}
      data-breath-item="card"
      data-breath-col={String(colIndex)}
      onPointerEnter={(e) => {
        setHovering(true)
        updateIndexFromPointer(e)
      }}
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
      {/* 预挂载全部扫览帧层，纯 GPU opacity 丝滑切帧、零闪烁 */}
      <div className="fh-wf-layer">
        {frames.map((frame, idx) => {
          const isCurrent = hovering ? idx === activeIdx : idx === finalIdx
          const isVideoFinal = Boolean(frame.isFinal && item.videoSrc)
          return (
            <div
              key={`${item.id}-f-${idx}`}
              className={`fh-scrub-frame ${isCurrent ? 'is-visible' : ''}`}
            >
              {isVideoFinal ? (
                <video
                  ref={videoRef}
                  className="fh-wf-media"
                  src={item.videoSrc}
                  poster={frame.url}
                  muted
                  loop
                  playsInline
                  preload="metadata"
                />
              ) : (
                <img
                  className="fh-wf-media"
                  src={frame.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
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
   3. 瀑布流区块容器（紧缝 10px · 12 列精编视觉节律）
   ============================================================================ */

export function HomeWaterfallBlock({
  items,
  pickedCardId,
  onPick,
}: {
  items: HomeWaterfallItem[]
  pickedCardId: string | null
  onPick: (seed: HomeComposerSeed, cardId: string) => void
}) {
  return (
    <section className="fh-wf-grid" aria-label="灵感作品瀑布流">
      {items.map((item, idx) => {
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
        const colIndex = idx % 3
        return item.mode === 'edit' ? (
          <EditSplitCard key={item.id} item={item} colIndex={colIndex} justPicked={isPicked} onPick={handlePick} />
        ) : (
          <GenerateScrubCard key={item.id} item={item} colIndex={colIndex} justPicked={isPicked} onPick={handlePick} />
        )
      })}
    </section>
  )
}
