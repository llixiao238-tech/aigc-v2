import { useCallback, useEffect, useRef, useState } from 'react'

export type MascotLifecycle =
  | 'idle'
  | 'thinking'
  | 'working'
  | 'waiting'
  | 'done'
  | 'error'

export interface DirectorClapperMascotProps {
  /** Agent 生命周期状态 */
  lifecycle: MascotLifecycle
  /** 用户正在输入（聚焦或近期键入） */
  isTyping?: boolean
  /** 最近一次键入脉冲计数（用于极轻节奏点头） */
  typeBeatSeq?: number
  /** 用户触发 / 或 @ 快捷菜单时的脉冲 */
  triggerPulseSeq?: number
  /** 预览素材切换时的脉冲（咔哒打板看新素材） */
  inspectPulseSeq?: number
  /** 用户发送消息后的脉冲（干脆打板开拍反馈） */
  sendPulseSeq?: number
  /** 用户确认拍板（审批通过 / 提交回答 / 验收继续）后的脉冲 */
  confirmPulseSeq?: number
  /** 用户取消 / 拒绝后的温和点头脉冲 */
  rejectPulseSeq?: number
  /** 对比模式开关（开启时左右扫视审片） */
  compareMode?: boolean
  /** 面板比例变化（用于拖拽宽度时的轻微惯性倾斜） */
  panelRatio?: number
  /** 预览是否展开（辅助微视线方向） */
  hasPreview?: boolean
  /** 进入轻度犯困的待机毫秒数（默认 25s） */
  drowsyMs?: number
  /** 进入深度沉睡的待机毫秒数（默认 55s） */
  deepSleepMs?: number
  /** 可选尺寸（默认 32px） */
  size?: number
}

type SleepStage = 'awake' | 'drowsy' | 'deep'

type ReactionType =
  | null
  | 'poke_clap'
  | 'poke_wink'
  | 'poke_hop'
  | 'inspect'
  | 'send_ack'
  | 'confirm_ack'
  | 'reject_ack'
  | 'wake_up'
  | 'compare_scan'
  | 'trigger_perk'
  | 'done_cheer'
  | 'error_shake'

/**
 * 极简打板小偶「CLIP / 场记」
 * - 轻松简洁的工业几何圆角机身 + 会开合的微缩场记板横杠 + 灵动胶囊双眸
 * - 双层动作驱动：
 *   1) 即时微反射：鼠标视线阻尼追踪、打字垂眼倾听、/ @ 抬板点亮、发消息打板、确认拍板欢呼、切素材打板、A/B对比左右审视、拖拽惯性、点击趣味反馈（无弹窗）
 *   2) 生命周期态：待机呼吸/自然眨眼/两段式犯困与沉睡(歪头+熟睡眼+zZ气泡+惊醒)、构思、拍摄执行(REC呼吸点)、待拍板、完成庆祝、遇阻轻摇
 */
export default function DirectorClapperMascot({
  lifecycle,
  isTyping = false,
  typeBeatSeq = 0,
  triggerPulseSeq = 0,
  inspectPulseSeq = 0,
  sendPulseSeq = 0,
  confirmPulseSeq = 0,
  rejectPulseSeq = 0,
  compareMode = false,
  panelRatio,
  hasPreview = false,
  drowsyMs = 25000,
  deepSleepMs = 55000,
  size = 32,
}: DirectorClapperMascotProps) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const pokeCycleRef = useRef(0)
  const reactionTimerRef = useRef<number | null>(null)
  const prevLifecycleRef = useRef<MascotLifecycle>(lifecycle)
  const prevCompareRef = useRef(compareMode)
  const prevRatioRef = useRef(panelRatio)
  const lastActivityRef = useRef<number>(Date.now())
  const sleepStageRef = useRef<SleepStage>('awake')

  const [reaction, setReaction] = useState<ReactionType>(null)
  const [reactionAlt, setReactionAlt] = useState(false)
  const [blinking, setBlinking] = useState(false)
  const [sleepStage, setSleepStage] = useState<SleepStage>('awake')
  const [hovered, setHovered] = useState(false)
  const [ratioTilt, setRatioTilt] = useState(0)
  const [typeNod, setTypeNod] = useState(false)

  // 平滑视线偏移（px，SVG 坐标系内限制 ±2.4）
  const [look, setLook] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const targetLookRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const currentLookRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const rafRef = useRef<number | null>(null)

  const triggerReaction = useCallback((next: ReactionType, durationMs: number) => {
    if (reactionTimerRef.current) {
      window.clearTimeout(reactionTimerRef.current)
      reactionTimerRef.current = null
    }
    setReaction(next)
    setReactionAlt((v) => !v)
    if (next && durationMs > 0) {
      reactionTimerRef.current = window.setTimeout(() => {
        setReaction(null)
        reactionTimerRef.current = null
      }, durationMs)
    }
  }, [])

  useEffect(() => {
    return () => {
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current)
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current)
    }
  }, [])

  // 驱动轻量 rAF 弹簧平滑插值（稳定后自动休眠，零空转）
  const ensureLookLoop = useCallback(() => {
    if (rafRef.current !== null) return
    const tick = () => {
      const cur = currentLookRef.current
      const tgt = targetLookRef.current
      const dx = tgt.x - cur.x
      const dy = tgt.y - cur.y
      if (Math.abs(dx) < 0.03 && Math.abs(dy) < 0.03) {
        cur.x = tgt.x
        cur.y = tgt.y
        setLook({ x: cur.x, y: cur.y })
        rafRef.current = null
        return
      }
      cur.x += dx * 0.2
      cur.y += dy * 0.2
      setLook({ x: Number(cur.x.toFixed(2)), y: Number(cur.y.toFixed(2)) })
      rafRef.current = window.requestAnimationFrame(tick)
    }
    rafRef.current = window.requestAnimationFrame(tick)
  }, [])

  const wakeUp = useCallback(
    (playWakeAnim = true) => {
      lastActivityRef.current = Date.now()
      const prevStage = sleepStageRef.current
      if (prevStage !== 'awake') {
        sleepStageRef.current = 'awake'
        setSleepStage('awake')
        if (playWakeAnim && prevStage === 'deep') {
          triggerReaction('wake_up', 580)
        }
      }
    },
    [triggerReaction],
  )

  // 1) 全局鼠键/滚轮活动感知 + 视线追踪 + 沉睡唤醒
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      wakeUp(true)
      if (isTyping || lifecycle === 'thinking' || lifecycle === 'working') return
      const el = btnRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0) return
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      const rawDx = e.clientX - cx
      const rawDy = e.clientY - cy
      const dist = Math.hypot(rawDx, rawDy) || 1
      const mag = Math.min(1, dist / 260)
      targetLookRef.current = {
        x: (rawDx / dist) * 2.2 * mag,
        y: (rawDy / dist) * 1.7 * mag,
      }
      ensureLookLoop()
    }
    const onGeneralActivity = () => {
      wakeUp(true)
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('keydown', onGeneralActivity, { passive: true })
    window.addEventListener('mousedown', onGeneralActivity, { passive: true })
    window.addEventListener('wheel', onGeneralActivity, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('keydown', onGeneralActivity)
      window.removeEventListener('mousedown', onGeneralActivity)
      window.removeEventListener('wheel', onGeneralActivity)
    }
  }, [ensureLookLoop, isTyping, lifecycle, wakeUp])

  // 2) 状态变化驱动视线归位与特定微动作
  useEffect(() => {
    if (isTyping) {
      wakeUp(true)
      // 打字时自然垂眼看向下方的输入框
      targetLookRef.current = { x: 0.2, y: 1.9 }
      ensureLookLoop()
      return
    }
    if (lifecycle === 'thinking') {
      wakeUp(false)
      targetLookRef.current = { x: 0.9, y: -1.1 }
      ensureLookLoop()
      return
    }
    if (lifecycle === 'working') {
      wakeUp(false)
      targetLookRef.current = { x: 0, y: hasPreview ? 0.8 : 0 }
      ensureLookLoop()
      return
    }
    if (lifecycle === 'waiting') {
      wakeUp(false)
      targetLookRef.current = { x: 0, y: 0 }
      ensureLookLoop()
      return
    }
    if (lifecycle === 'error') {
      wakeUp(false)
      targetLookRef.current = { x: 0, y: 0.9 }
      ensureLookLoop()
    }
  }, [ensureLookLoop, hasPreview, isTyping, lifecycle, wakeUp])

  // 3) 生命周期切换瞬态动作（完成欢呼 / 报错轻摇 / 开拍打板）
  useEffect(() => {
    const prev = prevLifecycleRef.current
    prevLifecycleRef.current = lifecycle
    if (prev === lifecycle) return
    wakeUp(false)

    if (lifecycle === 'done') {
      triggerReaction('done_cheer', 1250)
    } else if (lifecycle === 'error') {
      triggerReaction('error_shake', 700)
    } else if (lifecycle === 'working' && (prev === 'idle' || prev === 'thinking')) {
      triggerReaction('inspect', 560)
    }
  }, [lifecycle, triggerReaction, wakeUp])

  // 4) 打字节奏极轻微点头
  useEffect(() => {
    if (typeBeatSeq <= 0) return
    wakeUp(false)
    setTypeNod(true)
    const t = window.setTimeout(() => setTypeNod(false), 140)
    return () => window.clearTimeout(t)
  }, [typeBeatSeq, wakeUp])

  // 5) 触发 / 或 @ 时抬板点亮
  useEffect(() => {
    if (triggerPulseSeq <= 0) return
    wakeUp(false)
    triggerReaction('trigger_perk', 640)
  }, [triggerPulseSeq, triggerReaction, wakeUp])

  // 6) 切换预览素材时利落打板 + 向下看一眼
  useEffect(() => {
    if (inspectPulseSeq <= 0) return
    wakeUp(false)
    targetLookRef.current = { x: 0, y: 1.5 }
    ensureLookLoop()
    triggerReaction('inspect', 580)
  }, [ensureLookLoop, inspectPulseSeq, triggerReaction, wakeUp])

  // 6b) 用户发送消息：干脆利落打板开拍反馈（Action!）
  useEffect(() => {
    if (sendPulseSeq <= 0) return
    wakeUp(false)
    targetLookRef.current = { x: 0, y: 0 }
    ensureLookLoop()
    triggerReaction('send_ack', 760)
  }, [ensureLookLoop, sendPulseSeq, triggerReaction, wakeUp])

  // 6c) 用户确认拍板（审批通过 / 提交回答 / 验收继续）：开心笑眼 + 双击打板 + 星光
  useEffect(() => {
    if (confirmPulseSeq <= 0) return
    wakeUp(false)
    targetLookRef.current = { x: 0, y: 0 }
    ensureLookLoop()
    triggerReaction('confirm_ack', 900)
  }, [confirmPulseSeq, ensureLookLoop, triggerReaction, wakeUp])

  // 6d) 用户取消 / 拒绝审批：温和懂事点头合板
  useEffect(() => {
    if (rejectPulseSeq <= 0) return
    wakeUp(false)
    targetLookRef.current = { x: 0, y: 0.6 }
    ensureLookLoop()
    triggerReaction('reject_ack', 560)
  }, [ensureLookLoop, rejectPulseSeq, triggerReaction, wakeUp])

  // 7) 切入 A/B 对比模式时左右扫视审片
  useEffect(() => {
    const prev = prevCompareRef.current
    prevCompareRef.current = compareMode
    if (!prev && compareMode) {
      wakeUp(false)
      triggerReaction('compare_scan', 920)
    }
  }, [compareMode, triggerReaction, wakeUp])

  // 8) 面板宽度拖拽时的轻微水平惯性倾斜
  useEffect(() => {
    if (panelRatio === undefined) return
    const prev = prevRatioRef.current
    prevRatioRef.current = panelRatio
    if (prev === undefined || Math.abs(panelRatio - prev) < 0.002) return
    const delta = panelRatio - prev
    const tilt = Math.max(-6, Math.min(6, delta * 90))
    setRatioTilt(tilt)
    const t = window.setTimeout(() => setRatioTilt(0), 220)
    return () => window.clearTimeout(t)
  }, [panelRatio])

  // 9) 自然随机眨眼（每 3.6~6.4s 轻眨一次）
  useEffect(() => {
    let alive = true
    let outerTimer: number | null = null
    let innerTimer: number | null = null

    const scheduleBlink = () => {
      const delay = 3600 + Math.random() * 2800
      outerTimer = window.setTimeout(() => {
        if (!alive) return
        if (sleepStageRef.current === 'awake' && lifecycle !== 'error') {
          setBlinking(true)
          innerTimer = window.setTimeout(() => {
            if (alive) setBlinking(false)
            if (alive) scheduleBlink()
          }, 130)
        } else {
          scheduleBlink()
        }
      }, delay)
    }
    scheduleBlink()
    return () => {
      alive = false
      if (outerTimer) window.clearTimeout(outerTimer)
      if (innerTimer) window.clearTimeout(innerTimer)
    }
  }, [lifecycle])

  // 10) 长时间待机两段式睡眠：25s 犯困小憩 -> 55s 深度沉睡（歪头 + 熟睡眼 + z Z 漂浮气泡）
  useEffect(() => {
    const id = window.setInterval(() => {
      if (lifecycle !== 'idle' || isTyping || hovered) {
        if (sleepStageRef.current !== 'awake') {
          sleepStageRef.current = 'awake'
          setSleepStage('awake')
        }
        return
      }
      const idleElapsed = Date.now() - lastActivityRef.current
      if (idleElapsed >= deepSleepMs) {
        if (sleepStageRef.current !== 'deep') {
          sleepStageRef.current = 'deep'
          setSleepStage('deep')
          targetLookRef.current = { x: 0, y: 0.6 }
          ensureLookLoop()
        }
      } else if (idleElapsed >= drowsyMs) {
        if (sleepStageRef.current !== 'drowsy') {
          sleepStageRef.current = 'drowsy'
          setSleepStage('drowsy')
          targetLookRef.current = { x: 0, y: 0.4 }
          ensureLookLoop()
        }
      }
    }, 2000)
    return () => window.clearInterval(id)
  }, [deepSleepMs, drowsyMs, ensureLookLoop, hovered, isTyping, lifecycle])

  // 点击纯动作反馈（无弹窗，轮换 3 种轻松有趣的场记微交互）
  const handlePoke = () => {
    wakeUp(false)
    const idx = pokeCycleRef.current % 3
    pokeCycleRef.current += 1
    if (idx === 0) {
      triggerReaction('poke_clap', 780)
    } else if (idx === 1) {
      triggerReaction('poke_wink', 760)
    } else {
      triggerReaction('poke_hop', 820)
    }
  }

  // 决定当前眼型与配色
  const isHappyEyes =
    reaction === 'poke_clap' ||
    reaction === 'poke_hop' ||
    reaction === 'confirm_ack' ||
    reaction === 'done_cheer' ||
    lifecycle === 'done'
  const isWinkEyes = reaction === 'poke_wink'
  const isPerkEyes =
    reaction === 'trigger_perk' ||
    reaction === 'send_ack' ||
    reaction === 'wake_up' ||
    hovered
  const isErrorEyes = lifecycle === 'error' || reaction === 'error_shake'
  const isThinking = lifecycle === 'thinking'
  const isWorking = lifecycle === 'working'
  const isWaiting = lifecycle === 'waiting'
  const isDrowsy = sleepStage === 'drowsy'
  const isDeepSleep = sleepStage === 'deep'

  const eyeColor = isErrorEyes
    ? '#fca5a5'
    : isHappyEyes || reaction === 'trigger_perk' || reaction === 'send_ack'
      ? '#a7f3d0'
      : '#eef8f4'

  const accentGlow = isErrorEyes
    ? 'rgba(248, 113, 113, 0.34)'
    : isWaiting
      ? 'rgba(251, 191, 36, 0.32)'
      : isDeepSleep
        ? 'rgba(110, 231, 183, 0.1)'
        : isWorking || isHappyEyes || reaction === 'send_ack'
          ? 'rgba(52, 211, 153, 0.38)'
          : 'rgba(110, 231, 183, 0.2)'

  const reactionClass = reaction ? `is-react-${reaction}${reactionAlt ? ' is-alt' : ''}` : ''
  const stateClass = `is-life-${lifecycle}`

  const stateTitleMap: Record<MascotLifecycle, string> = {
    idle: isDeepSleep ? '打盹沉睡中… 戳我或动动鼠标叫醒' : isDrowsy ? '有点犯困啦… 点我打个板' : '导演小偶 · 点我打个板',
    thinking: '构思分镜与方案中…',
    working: '正在开机执行中…',
    waiting: '等待导演拍板确认',
    done: '搞定收工！',
    error: '遇到一点小状况',
  }

  return (
    <button
      ref={btnRef}
      type="button"
      className={[
        'fws-clapper-mascot',
        stateClass,
        reactionClass,
        isDrowsy ? 'is-drowsy' : '',
        isDeepSleep ? 'is-deep-sleep' : '',
        isTyping ? 'is-typing' : '',
        typeNod ? 'is-type-nod' : '',
        hovered ? 'is-hovered' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        width: size,
        height: size,
        ['--mascot-glow' as string]: accentGlow,
        ['--mascot-tilt' as string]: `${ratioTilt.toFixed(1)}deg`,
      }}
      onClick={handlePoke}
      onMouseEnter={() => {
        wakeUp(true)
        setHovered(true)
      }}
      onMouseLeave={() => setHovered(false)}
      title={stateTitleMap[lifecycle]}
      aria-label={stateTitleMap[lifecycle]}
    >
      <svg
        viewBox="0 0 40 40"
        width={size}
        height={size}
        fill="none"
        className="fws-clapper-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="fwsClapperBodyGrad" x1="6" y1="14" x2="34" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#26312e" />
            <stop offset="100%" stopColor="#141a18" />
          </linearGradient>
          <linearGradient id="fwsClapperStickGrad" x1="6" y1="8" x2="34" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2e3a36" />
            <stop offset="100%" stopColor="#1a2220" />
          </linearGradient>
          <clipPath id="fwsClapperStickClip">
            <rect x="6.5" y="9" width="27" height="5.4" rx="2.4" />
          </clipPath>
        </defs>

        {/* 整体身体组（薄荷青小球 · 负责轻弹/歪头/呼吸/摇头动效） */}
        <g className="fws-clapper-rig">
          {/* 底部柔和接触影 */}
          <ellipse cx="20" cy="36.8" rx="9.5" ry="1.7" fill="rgba(26, 26, 24, 0.14)" className="fws-clapper-shadow" />

          {/* 点击 / 确认拍板 / 完成时顶部飘出的 2 颗极简轻星光 */}
          {(reaction === 'poke_clap' ||
            reaction === 'poke_hop' ||
            reaction === 'confirm_ack' ||
            reaction === 'done_cheer') && (
            <g className="fws-clapper-sparks">
              <circle cx="33.5" cy="6.2" r="1.6" fill="#4bb8a9" />
              <circle cx="29" cy="3.8" r="1.1" fill="#f59e0b" />
            </g>
          )}

          {/* 深度沉睡时右上方缓缓飘出的极简 z Z 呼吸浮字 */}
          {isDeepSleep && (
            <g className="fws-clapper-zzz" aria-hidden="true">
              <text x="31" y="10.2" className="fws-clapper-z fws-clapper-z1" style={{ fill: '#666662' }}>
                z
              </text>
              <text x="34.8" y="5.6" className="fws-clapper-z fws-clapper-z2" style={{ fill: '#666662' }}>
                Z
              </text>
            </g>
          )}

          {/* 1) 薄荷青哑光圆球机身（匹配原型标志性视觉） */}
          <circle
            cx="20"
            cy="20"
            r="15.5"
            fill={isErrorEyes ? '#e5484d' : '#4bb8a9'}
            stroke={
              isWaiting
                ? '#f59e0b'
                : isWorking || isThinking
                  ? 'rgba(75, 184, 169, 0.35)'
                  : 'rgba(26, 26, 24, 0.06)'
            }
            strokeWidth={isWaiting ? '1.6' : '0.8'}
          />

          {/* 执行态 / 待确认态右上角轻提示呼吸点 */}
          {(isWorking || isWaiting || isThinking) && (
            <circle
              cx="32"
              cy="9.2"
              r="2.4"
              fill={isWaiting ? '#f59e0b' : '#181818'}
              stroke="#ffffff"
              strokeWidth="1.2"
              className="fws-clapper-rec-dot"
            />
          )}

          {/* 2) 标志性微斜白眸层（-14deg 斜倾 · 随光标阻尼位移 + 全部灵动表情） */}
          <g
            className="fws-clapper-eyes-wrap"
            style={{
              transform:
                reaction === 'compare_scan'
                  ? undefined
                  : `translate(${look.x}px, ${look.y}px)`,
            }}
          >
            {isHappyEyes ? (
              <>
                <path d="M13.6 19.6 C14.4 16.8, 17.6 16.8, 18.4 19.6" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" />
                <path d="M21.4 18.4 C22.2 15.6, 25.4 15.6, 26.2 18.4" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" />
              </>
            ) : isWinkEyes ? (
              <>
                <rect x="15.1" y="13.8" width="3.3" height="8.2" rx="1.65" fill="#ffffff" transform="rotate(-14 16.8 17.9)" />
                <path d="M21.4 18.2 C22.4 15.8, 25.4 15.8, 26.4 18.2" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
              </>
            ) : isErrorEyes ? (
              <>
                <path d="M14.2 16.8 L18.2 18.5 L14.2 20.2" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M26.2 15.8 L22.2 17.5 L26.2 19.2" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
              </>
            ) : isDeepSleep ? (
              <>
                <path d="M13.8 18.6 C14.6 20.9, 17.4 20.9, 18.2 18.6" stroke="rgba(255,255,255,0.84)" strokeWidth="2" strokeLinecap="round" />
                <path d="M21.6 17.4 C22.4 19.7, 25.2 19.7, 26 17.4" stroke="rgba(255,255,255,0.84)" strokeWidth="2" strokeLinecap="round" />
              </>
            ) : isDrowsy ? (
              <>
                <line x1="14.2" y1="19.2" x2="18.2" y2="18.4" stroke="rgba(255,255,255,0.86)" strokeWidth="2.1" strokeLinecap="round" />
                <line x1="21.8" y1="17.8" x2="25.8" y2="17" stroke="rgba(255,255,255,0.86)" strokeWidth="2.1" strokeLinecap="round" />
              </>
            ) : blinking ? (
              <>
                <rect x="14.4" y="18.2" width="4.4" height="1.5" rx="0.75" fill="#ffffff" transform="rotate(-14 16.6 19)" />
                <rect x="21.8" y="16.8" width="4.4" height="1.5" rx="0.75" fill="#ffffff" transform="rotate(-14 24 17.5)" />
              </>
            ) : isThinking ? (
              <>
                <rect x="15" y="15.8" width="3.5" height="5.2" rx="1.75" fill="#ffffff" transform="rotate(-14 16.7 18.4)" />
                <rect x="22.3" y="14.4" width="3.5" height="5.2" rx="1.75" fill="#ffffff" transform="rotate(-14 24 17)" />
              </>
            ) : (
              <>
                <rect
                  x={isPerkEyes ? 14.9 : 15.2}
                  y={isPerkEyes ? 12.6 : 13.4}
                  width={isPerkEyes ? 3.7 : 3.4}
                  height={isPerkEyes ? 9.4 : 8.4}
                  rx={isPerkEyes ? 1.85 : 1.7}
                  fill="#ffffff"
                  transform="rotate(-14 16.8 17.6)"
                />
                <rect
                  x={isPerkEyes ? 22.3 : 22.5}
                  y={isPerkEyes ? 11.4 : 12.2}
                  width={isPerkEyes ? 3.7 : 3.4}
                  height={isPerkEyes ? 9.4 : 8.4}
                  rx={isPerkEyes ? 1.85 : 1.7}
                  fill="#ffffff"
                  transform="rotate(-14 24.2 16.4)"
                />
              </>
            )}
          </g>
        </g>
      </svg>
    </button>
  )
}
