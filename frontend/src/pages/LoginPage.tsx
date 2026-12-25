import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, Copy, Eye, EyeOff, Loader2 } from 'lucide-react'
import { useAuth } from '../stores/auth'
import { resolveMediaUrl } from '../lib/mediaUrl'
import './LoginPage.css'

type AuthMode = 'login' | 'register'
type AuthStep = 'username' | 'password' | 'confirm'

const BETA_CONTACT_EMAIL = 'llixiao238@gmail.com'

interface LoginPageProps {
  initialMode?: AuthMode
  redirectTo?: string
}

interface AuthResponsePayload {
  token?: string
  userId?: number
  username?: string
  role?: string
  passwordResetRequired?: boolean
  message?: string
  error?: string
}

export default function LoginPage({ initialMode = 'login', redirectTo }: LoginPageProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { login } = useAuth()

  const orbRef = useRef<HTMLDivElement>(null)
  const userInputRef = useRef<HTMLInputElement>(null)
  const passInputRef = useRef<HTMLInputElement>(null)
  const confirmInputRef = useRef<HTMLInputElement>(null)
  const contactInputRef = useRef<HTMLInputElement>(null)
  const rafRef = useRef<number | null>(null)
  const gazeTargetRef = useRef<{ x: number; y: number }>({ x: 4.5, y: -3.5 })
  const ackTimerRef = useRef<number | null>(null)
  const shakeTimerRef = useRef<number | null>(null)
  const morphTimerRef = useRef<number | null>(null)
  const unlockTimerRef = useRef<number | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [step, setStep] = useState<AuthStep>('username')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [contact, setContact] = useState('')
  const [betaSubmitted, setBetaSubmitted] = useState(false)
  const [copiedEmail, setCopiedEmail] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [unlocked, setUnlocked] = useState(false)
  const [error, setError] = useState('')
  const [acking, setAcking] = useState(false)
  const [shaking, setShaking] = useState(false)
  const [morphing, setMorphing] = useState(false)

  // 同步路由 initialMode（/login vs /register）
  useEffect(() => {
    setMode(initialMode)
    setStep('username')
    setError('')
    setPassword('')
    setConfirmPassword('')
    setBetaSubmitted(false)
    setShowPassword(false)
    setUnlocked(false)
  }, [initialMode])

  // 更新标题并在卸载时还原
  useEffect(() => {
    const prevTitle = document.title
    document.title = mode === 'register' ? 'flow · 申请内测' : 'flow · 登录'
    return () => {
      document.title = prevTitle
    }
  }, [mode])

  // 自动聚焦当前步骤输入框
  useEffect(() => {
    if (unlocked) return
    const timer = window.setTimeout(() => {
      if (mode === 'register') {
        if (!betaSubmitted) contactInputRef.current?.focus()
      } else if (step === 'username') userInputRef.current?.focus()
      else if (step === 'password') passInputRef.current?.focus()
      else if (step === 'confirm') confirmInputRef.current?.focus()
    }, 60)
    return () => window.clearTimeout(timer)
  }, [step, mode, unlocked, betaSubmitted])

  // 清理定时器
  useEffect(() => {
    return () => {
      if (ackTimerRef.current !== null) window.clearTimeout(ackTimerRef.current)
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current)
      if (morphTimerRef.current !== null) window.clearTimeout(morphTimerRef.current)
      if (unlockTimerRef.current !== null) window.clearTimeout(unlockTimerRef.current)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    }
  }, [])

  // 眼神跟随（默认望向右上方用户胶囊，输入隐藏密码时礼貌扭头不看）
  useEffect(() => {
    const applyGaze = () => {
      rafRef.current = null
      const el = orbRef.current
      if (!el) return
      el.style.setProperty('--eye-x', `${gazeTargetRef.current.x.toFixed(2)}px`)
      el.style.setProperty('--eye-y', `${gazeTargetRef.current.y.toFixed(2)}px`)
    }

    const scheduleGaze = (x: number, y: number) => {
      gazeTargetRef.current = { x, y }
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(applyGaze)
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const el = orbRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      const dx = e.clientX - cx
      const dy = e.clientY - cy
      const dist = Math.hypot(dx, dy) || 1
      const strength = Math.min(1, dist / 280)
      scheduleGaze(2.8 + (dx / dist) * 4.5 * strength, -2.2 + (dy / dist) * 3.4 * strength)
    }

    scheduleGaze(4.5, -3.5)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => window.removeEventListener('pointermove', onPointerMove)
  }, [])

  const triggerAck = () => {
    setAcking(false)
    if (ackTimerRef.current !== null) window.clearTimeout(ackTimerRef.current)
    window.requestAnimationFrame(() => {
      setAcking(true)
      ackTimerRef.current = window.setTimeout(() => {
        setAcking(false)
        ackTimerRef.current = null
      }, 640)
    })
  }

  const triggerMorph = () => {
    setMorphing(false)
    if (morphTimerRef.current !== null) window.clearTimeout(morphTimerRef.current)
    window.requestAnimationFrame(() => {
      setMorphing(true)
      morphTimerRef.current = window.setTimeout(() => {
        setMorphing(false)
        morphTimerRef.current = null
      }, 460)
    })
  }

  const triggerShake = () => {
    setShaking(false)
    if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current)
    window.requestAnimationFrame(() => {
      setShaking(true)
      shakeTimerRef.current = window.setTimeout(() => {
        setShaking(false)
        shakeTimerRef.current = null
      }, 480)
    })
  }

  const switchMode = (nextMode: AuthMode) => {
    if (loading || unlocked) return
    setMode(nextMode)
    setStep('username')
    setError('')
    setPassword('')
    setConfirmPassword('')
    setBetaSubmitted(false)
    setShowPassword(false)
    triggerAck()
    triggerMorph()
  }

  const copyContactEmail = async () => {
    let ok = false
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(BETA_CONTACT_EMAIL)
        ok = true
      }
    } catch {
      ok = false
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea')
        ta.value = BETA_CONTACT_EMAIL
        ta.setAttribute('readonly', '')
        ta.style.position = 'fixed'
        ta.style.left = '-9999px'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        ok = document.execCommand('copy')
        document.body.removeChild(ta)
      } catch {
        ok = false
      }
    }
    if (ok) {
      setCopiedEmail(true)
      triggerAck()
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedEmail(false)
        copyTimerRef.current = null
      }, 2000)
    }
  }

  const goToStep = (target: AuthStep) => {
    if (loading || unlocked || target === step) return
    setError('')
    if (target === 'username') {
      setPassword('')
      setConfirmPassword('')
      setShowPassword(false)
    } else if (target === 'password') {
      setConfirmPassword('')
    }
    setStep(target)
    triggerMorph()
  }

  const toggleShowPassword = () => {
    setShowPassword((prev) => !prev)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !loading && !unlocked) {
      if (step === 'confirm') goToStep('password')
      else if (step === 'password') goToStep('username')
    }
  }

  const completeAuthSuccess = (payload: AuthResponsePayload, fallbackUsername: string) => {
    const token = payload.token
    if (!token) throw new Error('返回数据异常')

    setUnlocked(true)
    setLoading(false)
    triggerAck()

    const redirectParam = new URLSearchParams(location.search).get('redirect')
    const safeTarget =
      redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')
        ? redirectTo
        : redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')
          ? redirectParam
          : '/home'

    const finish = () => {
      login({
        token,
        role: payload.role || 'STUDENT',
        userId: payload.userId ?? 0,
        username: payload.username || fallbackUsername,
        passwordResetRequired: !!payload.passwordResetRequired,
      })
      navigate(safeTarget, { replace: true })
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (prefersReduced) {
      finish()
    } else {
      // 完整看清变清晰后的整张作品画面，再平滑切入主页
      unlockTimerRef.current = window.setTimeout(finish, 1150)
    }
  }

  const handleUsernameSubmit = () => {
    const clean = username.trim()
    if (!clean) {
      setError('请先输入账号')
      triggerShake()
      return
    }
    if (mode === 'register' && (clean.length < 2 || clean.length > 20)) {
      setError('账号需 2–20 个字符')
      triggerShake()
      return
    }
    setError('')
    triggerAck()
    triggerMorph()
    setStep('password')
  }

  const submitLogin = async () => {
    const clean = username.trim()
    if (!password) {
      setError('请先输入密码')
      triggerShake()
      return
    }
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: clean, password }),
      })
      const data = (await res.json().catch(() => ({}))) as AuthResponsePayload
      if (!res.ok) {
        setError(data.message || data.error || '账号或密码有误，请重试')
        setLoading(false)
        triggerShake()
        return
      }
      completeAuthSuccess(data, clean)
    } catch {
      setError('网络连接异常，请重试')
      setLoading(false)
      triggerShake()
    }
  }

  const handlePasswordAdvance = () => {
    if (mode === 'login') {
      void submitLogin()
      return
    }
    if (!password) {
      setError('请先输入密码')
      triggerShake()
      return
    }
    if (password.length < 6) {
      setError('密码至少 6 位')
      triggerShake()
      return
    }
    setError('')
    triggerAck()
    triggerMorph()
    setStep('confirm')
  }

  const submitRegister = async () => {
    const clean = username.trim()
    if (!confirmPassword) {
      setError('请先再次输入密码')
      triggerShake()
      return
    }
    if (confirmPassword !== password) {
      setError('两次输入的密码不一致')
      triggerShake()
      return
    }
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: clean, password }),
      })
      const data = (await res.json().catch(() => ({}))) as AuthResponsePayload
      if (!res.ok) {
        const msg = (data.message || data.error || '').includes('存在')
          ? '该账号已被注册'
          : data.message || data.error || '注册失败，请重试'
        setError(msg)
        setLoading(false)
        triggerShake()
        return
      }
      completeAuthSuccess(data, clean)
    } catch {
      setError('网络连接异常，请重试')
      setLoading(false)
      triggerShake()
    }
  }

  const submitBetaRequest = async () => {
    const clean = contact.trim()
    if (clean.length < 3) {
      setError('请先填写有效的联系方式（邮箱、微信号或手机号）')
      triggerShake()
      return
    }
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/beta-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: clean }),
      })
      const data = (await res.json().catch(() => ({}))) as AuthResponsePayload
      if (!res.ok) {
        setError(data.message || data.error || '发送失败，请稍后重试')
        setLoading(false)
        triggerShake()
        return
      }
      setLoading(false)
      setBetaSubmitted(true)
      setContact('')
      triggerAck()
      triggerMorph()
    } catch {
      setError('网络连接异常，请重试')
      setLoading(false)
      triggerShake()
    }
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (loading || unlocked) return
    if (mode === 'register') {
      if (!betaSubmitted) void submitBetaRequest()
      return
    }
    if (step === 'username') handleUsernameSubmit()
    else if (step === 'password') handlePasswordAdvance()
    else void submitRegister()
  }

  // 抬升后的清晰度递进（登录仅两步，每步对焦幅值更大：20 -> 12 -> 5 -> 1.2 -> 0）
  const trimmedUser = username.trim()
  let blurPx = 20
  let scale = 1.075
  let bright = 0.52
  let scrim = 0.78

  if (unlocked) {
    blurPx = 0
    scale = 1
    bright = 1
    scrim = 0.02
  } else if (mode === 'login') {
    if (step === 'username' && !trimmedUser) {
      blurPx = 20; scale = 1.075; bright = 0.52; scrim = 0.78
    } else if (step === 'username') {
      blurPx = 12; scale = 1.048; bright = 0.66; scrim = 0.60
    } else if (step === 'password' && !password) {
      blurPx = 5; scale = 1.022; bright = 0.80; scrim = 0.40
    } else {
      blurPx = 1.2; scale = 1.006; bright = 0.92; scrim = 0.22
    }
  } else {
    if (betaSubmitted) {
      blurPx = 6.5; scale = 1.028; bright = 0.78; scrim = 0.44
    } else if (contact.trim().length > 0) {
      blurPx = 11; scale = 1.045; bright = 0.66; scrim = 0.62
    } else {
      blurPx = 15; scale = 1.058; bright = 0.58; scrim = 0.74
    }
  }

  // 克制自然的电影字幕
  let subtitle = ''
  const isBetaNotice = mode === 'register' && !error && !loading
  if (error) {
    subtitle = error
  } else if (loading) {
    subtitle = mode === 'login' ? '正在验证…' : '正在发送…'
  } else if (mode === 'login') {
    if (step === 'username') {
      subtitle = '请输入账号'
    } else {
      subtitle = showPassword ? '已显示密码' : '请输入密码'
    }
  } else if (betaSubmitted) {
    subtitle = `已收到，我们会尽快联系你开通内测账号，问题可联系${BETA_CONTACT_EMAIL}`
  } else {
    subtitle = `感谢体验，请提供联系方式获取内测账号，问题可联系${BETA_CONTACT_EMAIL}`
  }

  const steps: AuthStep[] = mode === 'login' ? ['username', 'password'] : ['username']
  const stepIndex = steps.indexOf(step)
  const isShy = mode === 'login' && (step === 'password' || step === 'confirm') && !showPassword && !unlocked
  const currentValue =
    mode === 'register'
      ? contact.trim()
      : step === 'username'
        ? trimmedUser
        : step === 'password'
          ? password
          : confirmPassword
  const isReady = currentValue.length > 0

  const dynamicStyle = {
    '--fd-blur': `${blurPx}px`,
    '--fd-scale': String(scale),
    '--fd-bright': String(bright),
    '--fd-scrim': String(scrim),
  } as React.CSSProperties

  const subKey = `${mode}-${step}-${error ? 'err' : loading ? 'busy' : showPassword ? 'show' : 'norm'}-${error}`

  return (
    <div style={dynamicStyle} className={`fd-root ${unlocked ? 'is-unlocked' : ''}`}>
      {/* 等距纯黑外框包裹的圆角电影作品画板 */}
      <div className="fd-canvas">
        <img
          src={resolveMediaUrl('/home-showcase/p1-crimson-final.jpg')}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="fd-backdrop-img"
        />
        <div className="fd-scrim" aria-hidden="true" />

        <div className="fd-ui-layer">
          {/* 居中偏上：放大的 flow 雕塑字标 */}
          <Link to="/home" className="fd-brand">
            flow
          </Link>

          {/* 居中舞台：路径 C 单胶囊原地切换 + 珍珠白 3D Agent + 无框电影字幕 */}
          <form
            className="fd-stage"
            onSubmit={handleFormSubmit}
            onKeyDown={handleKeyDown}
            noValidate
          >
            <h1 className="fd-sr-only">
              {mode === 'register' ? '申请 flow 内测账号' : '登录 flow'}
            </h1>

            {/* 偏右上：唯一输入胶囊 + 无框微字回显与步骤光点 */}
            <div className="fd-user-zone">
              <div className="fd-meta-row">
                {mode === 'login' && step !== 'username' ? (
                  <button
                    type="button"
                    className="fd-back-echo"
                    onClick={() => goToStep('username')}
                    aria-label={`修改账号 ${trimmedUser}`}
                  >
                    <ArrowLeft size={14} strokeWidth={2.7} className="fd-back-echo-arrow" aria-hidden="true" />
                    <span className="fd-back-echo-text">{trimmedUser}</span>
                  </button>
                ) : (
                  <span className="fd-meta-spacer" />
                )}

                {mode === 'login' && (
                  <div className="fd-dots" role="tablist" aria-label="步骤">
                    {steps.map((s, idx) => {
                      const isDone = idx < stepIndex
                      const isActive = idx === stepIndex
                      return isDone ? (
                        <button
                          key={s}
                          type="button"
                          className="fd-dot is-done"
                          aria-label={`返回第 ${idx + 1} 步`}
                          onClick={() => goToStep(s)}
                        />
                      ) : (
                        <span
                          key={s}
                          className={`fd-dot ${isActive ? 'is-active' : ''}`}
                          aria-hidden="true"
                        />
                      )
                    })}
                  </div>
                )}
              </div>

              <div className={`fd-capsule ${morphing ? 'is-morph' : ''} ${shaking ? 'is-jitter' : ''} ${error ? 'is-error' : ''}`}>
                {mode === 'register' ? (
                  <input
                    ref={contactInputRef}
                    id="fd-beta-contact"
                    name="contact"
                    type="text"
                    className="fd-input"
                    value={contact}
                    onChange={(e) => {
                      setContact(e.target.value)
                      if (error) setError('')
                    }}
                    placeholder={betaSubmitted ? '已发送，等待联系…' : '邮箱 / 微信号 / 手机号'}
                    aria-label="联系方式"
                    autoComplete="email"
                    autoFocus
                    disabled={loading || betaSubmitted}
                  />
                ) : step === 'username' ? (
                  <input
                    ref={userInputRef}
                    id="fd-username"
                    name="username"
                    type="text"
                    className="fd-input"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value)
                      if (error) setError('')
                    }}
                    aria-label="账号"
                    autoComplete="username"
                    autoFocus
                    disabled={unlocked}
                  />
                ) : step === 'password' ? (
                  <input
                    ref={passInputRef}
                    id="fd-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    className="fd-input"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (error) setError('')
                    }}
                    aria-label="密码"
                    autoComplete="current-password"
                    disabled={loading || unlocked}
                  />
                ) : (
                  <input
                    ref={confirmInputRef}
                    id="fd-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    className="fd-input"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value)
                      if (error) setError('')
                    }}
                    aria-label="确认密码"
                    autoComplete="new-password"
                    disabled={loading || unlocked}
                  />
                )}

                {mode === 'login' && (step === 'password' || step === 'confirm') && (
                  <button
                    type="button"
                    className="fd-eye-btn"
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    aria-pressed={showPassword}
                    onClick={toggleShowPassword}
                    disabled={loading || unlocked}
                  >
                    {showPassword ? (
                      <EyeOff size={15} strokeWidth={1.9} aria-hidden="true" />
                    ) : (
                      <Eye size={15} strokeWidth={1.9} aria-hidden="true" />
                    )}
                  </button>
                )}

                <button
                  type="submit"
                  className={`fd-send-btn ${isReady && !betaSubmitted ? 'is-ready' : ''} ${betaSubmitted ? 'is-done' : ''}`}
                  aria-label={
                    mode === 'register'
                      ? betaSubmitted
                        ? '已发送'
                        : '发送联系方式'
                      : step === 'username'
                        ? '下一步'
                        : '登录'
                  }
                  disabled={loading || unlocked || betaSubmitted}
                >
                  {loading ? (
                    <Loader2 size={15} className="fd-spin" aria-hidden="true" />
                  ) : betaSubmitted ? (
                    <Check size={16} strokeWidth={2.4} aria-hidden="true" />
                  ) : (
                    <ArrowRight size={16} strokeWidth={2.3} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* 偏左下：珍珠白 3D Agent 球体（高对比度「扭头不看」表情）+ 无框灵动字幕 */}
            <div className="fd-agent-row">
              <div
                ref={orbRef}
                className={`fd-orb-wrap ${isShy ? 'is-shy' : ''} ${acking ? 'is-ack' : ''} ${shaking ? 'is-shake' : ''}`}
                aria-hidden="true"
              >
                <span className="fd-orb-halo" />
                <span className="fd-orb-ripple" />
                <div className="fd-orb-body">
                  <svg className="fd-orb-svg" viewBox="-40 -40 80 80">
                    <defs>
                      <radialGradient id="fdPearlDome" cx="35%" cy="26%" r="74%">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="58%" stopColor="#f0f0f5" />
                        <stop offset="100%" stopColor="#c4c4d0" />
                      </radialGradient>
                      <filter id="fdPearlDrop" x="-40%" y="-40%" width="180%" height="180%">
                        <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000000" floodOpacity="0.46" />
                      </filter>
                    </defs>
                    <g filter="url(#fdPearlDrop)">
                      <circle cx="0" cy="0" r="30.5" fill="url(#fdPearlDome)" />
                      <g className="fd-orb-gaze">
                        <g className="fd-orb-blink">
                          <g className="fd-orb-eye-l">
                            <rect
                              x="-9.4"
                              y="-8.4"
                              width="6.4"
                              height="16.4"
                              rx="3.2"
                              fill="#09090b"
                              transform="rotate(-12 -6.2 -0.2)"
                            />
                          </g>
                          <g className="fd-orb-eye-r">
                            <rect
                              x="3.2"
                              y="-10.6"
                              width="6.4"
                              height="16.4"
                              rx="3.2"
                              fill="#09090b"
                              transform="rotate(-12 6.4 -2.4)"
                            />
                          </g>
                        </g>
                      </g>
                    </g>
                  </svg>
                </div>
              </div>

              <div
                className={`fd-subtitle-wrap ${error ? 'is-error' : ''} ${isBetaNotice ? 'is-wide' : ''}`}
                role={error ? 'alert' : 'status'}
                aria-live="polite"
              >
                <span className={`fd-eq ${acking || loading ? 'is-speaking' : ''}`} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <div className="fd-subtitle-body">
                  <span key={`${subKey}-${betaSubmitted ? 'ok' : 'ask'}`} className="fd-subtitle">
                    {subtitle}
                  </span>
                  {isBetaNotice && (
                    <button
                      type="button"
                      className={`fd-copy-btn ${copiedEmail ? 'is-copied' : ''}`}
                      onClick={() => void copyContactEmail()}
                      aria-label={`一键复制邮箱 ${BETA_CONTACT_EMAIL}`}
                    >
                      {copiedEmail ? (
                        <Check size={12} strokeWidth={2.4} aria-hidden="true" />
                      ) : (
                        <Copy size={12} strokeWidth={2.1} aria-hidden="true" />
                      )}
                      <span>{copiedEmail ? '已复制邮箱' : '一键复制邮箱'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </form>

          {/* 居中偏下：极简注册/登录切换（弹性圆点微动效） */}
          <button
            type="button"
            className="fd-bottom-switch"
            onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
          >
            <span className="fd-switch-pip" aria-hidden="true" />
            <span>{mode === 'login' ? '注册账号' : '返回登录'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
