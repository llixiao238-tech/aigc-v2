import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Film, Loader2, Lock, User, AlertCircle } from 'lucide-react'
import { api } from '../api/client'
import { useAuth } from '../stores/auth'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) {
      setError('请输入用户名和密码')
      return
    }
    setError('')
    setLoading(true)
    try {
      const data = await api<{
        token: string
        role: string
        userId: number
        username: string
        passwordResetRequired?: boolean
      }>('/api/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      })
      const token = data.token
      if (!token) throw new Error('登录返回数据异常')
      login({
        token,
        role: data.role || 'STUDENT',
        userId: data.userId,
        username: data.username || username.trim(),
        passwordResetRequired: !!data.passwordResetRequired,
      })
      const redirectParam = new URLSearchParams(location.search).get('redirect')
      const safeTarget =
        redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')
          ? redirectParam
          : '/home'
      navigate(safeTarget, { replace: true })
    } catch (err: any) {
      setError(err?.message || '登录失败，请重试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="dc-stage">
      <style>{`
        /* === Director's Cut Room — 登录页电影感编辑设计 === */
        .dc-stage {
          --dc-cyan: #6ee7f0;
          --dc-amber: #e8b05a;
          --dc-warm: #0b0a0d;
          --font-inner: 'Inter', system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif;
          /* 电影感暗房固定配色：本页背景强制深色，文字/边框变量需锁定浅色值，
             避免白天模式下全局深色文字（text-primary #1d1d1f 等）叠在深底上发暗看不清 */
          --text-primary: #ffffff;
          --text-secondary: #a8a8b3;
          --text-muted: #83838f;
          --border-strong: rgba(255, 255, 255, 0.16);
          --accent: #8b5cf6;
          --error: #f87171;
          --error-light: rgba(248, 113, 113, 0.12);
          position: relative;
          height: 100%;
          min-height: 125vh;
          width: 100%;
          overflow: hidden;
          display: block;
          background:
            radial-gradient(1100px 680px at 22% 30%, rgba(124, 58, 237, 0.20), transparent 60%),
            radial-gradient(820px 520px at 78% 72%, rgba(110, 231, 240, 0.07), transparent 55%),
            linear-gradient(180deg, #0c0a0e 0%, #08070a 100%);
          color: var(--text-primary);
        }

        /* 胶片颗粒 */
        .dc-grain {
          position: absolute;
          inset: -50%;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
          background-size: 180px 180px;
          opacity: 0.055;
          mix-blend-mode: overlay;
          pointer-events: none;
          z-index: 4;
          animation: dc-grain 0.5s steps(2) infinite;
        }
        @keyframes dc-grain {
          0%   { transform: translate(0, 0); }
          50%  { transform: translate(-12px, 8px); }
          100% { transform: translate(8px, -12px); }
        }

        /* 暗角 */
        .dc-vignette {
          position: absolute;
          inset: 0;
          background: radial-gradient(125% 100% at 50% 42%, transparent 52%, rgba(0, 0, 0, 0.6) 100%);
          pointer-events: none;
          z-index: 3;
        }

        /* 字幕黑边 */
        .dc-bar {
          position: absolute;
          left: 0;
          right: 0;
          height: 6.4vh;
          background: #000;
          z-index: 6;
          pointer-events: none;
        }
        .dc-bar--top {
          top: 0;
          transform-origin: top;
          border-bottom: 1px solid rgba(255, 255, 255, 0.04);
          animation: dc-bar-top 0.95s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .dc-bar--bottom {
          bottom: 0;
          transform-origin: bottom;
          border-top: 1px solid rgba(255, 255, 255, 0.04);
          animation: dc-bar-bottom 0.95s cubic-bezier(0.22, 1, 0.36, 1) 0.05s both;
        }
        @keyframes dc-bar-top { from { transform: scaleY(0); } to { transform: scaleY(1); } }
        @keyframes dc-bar-bottom { from { transform: scaleY(0); } to { transform: scaleY(1); } }

        /* 变形宽银幕光晕 */
        .dc-flare {
          position: absolute;
          top: 33%;
          left: 0;
          width: 100%;
          height: 1px;
          z-index: 2;
          pointer-events: none;
        }
        .dc-flare__streak {
          position: absolute;
          top: -34px;
          left: -10%;
          width: 120%;
          height: 68px;
          background: radial-gradient(ellipse at center, rgba(110, 231, 240, 0.24), transparent 62%);
          filter: blur(16px);
          animation: dc-flare-idle 11s ease-in-out infinite;
        }
        .dc-flare__core {
          position: absolute;
          top: 0;
          left: 0;
          width: 58%;
          height: 1px;
          transform: translateX(-100%);
          background: linear-gradient(90deg, transparent, rgba(110, 231, 240, 0.95), rgba(255, 255, 255, 0.92), rgba(110, 231, 240, 0.95), transparent);
          box-shadow: 0 0 14px rgba(110, 231, 240, 0.85), 0 0 46px rgba(110, 231, 240, 0.4);
          animation: dc-flare-sweep 2.3s cubic-bezier(0.22, 1, 0.36, 1) 0.45s 1 both;
        }
        @keyframes dc-flare-sweep {
          0%   { transform: translateX(-100%); opacity: 0; }
          10%  { opacity: 1; }
          70%  { opacity: 0.9; }
          100% { transform: translateX(180%); opacity: 0; }
        }
        @keyframes dc-flare-idle {
          0%, 100% { opacity: 0.32; transform: translateX(0); }
          50%      { opacity: 0.6;  transform: translateX(3%); }
        }

        /* 双栏栅格 */
        .dc-grid {
          position: relative;
          z-index: 7;
          height: 100%;
          width: 100%;
          display: grid;
          grid-template-columns: 1.2fr 56px minmax(380px, 460px);
          align-items: stretch;
        }

        /* 左：编辑式片头卡 */
        .dc-editorial {
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 26px;
          padding: 0 6vw 0 7.5vw;
          max-width: 760px;
        }
        .dc-eyebrow {
          font-family: var(--font-mono);
          font-size: 11px;
          letter-spacing: 0.42em;
          text-transform: uppercase;
          color: var(--text-muted);
          opacity: 0;
          animation: dc-fade-up 0.7s ease 0.5s both;
        }
        .dc-eyebrow b {
          color: var(--dc-cyan);
          font-weight: 600;
          letter-spacing: 0.42em;
        }
        .dc-hero {
          font-family: 'Fraunces', 'Songti SC', 'SimSun', serif;
          font-style: italic;
          font-weight: 400;
          font-size: clamp(56px, 7.4vw, 112px);
          line-height: 0.9;
          letter-spacing: -0.025em;
          color: #f7f5f2;
          margin: 0;
          font-variation-settings: 'opsz' 120, 'SOFT' 50;
        }
        .dc-hero__line { display: block; overflow: hidden; }
        .dc-hero__line + .dc-hero__line { margin-top: 2px; }
        .dc-hero__inner {
          display: block;
          transform: translateY(110%);
          animation: dc-rise 1.05s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .dc-hero__line:nth-child(2) .dc-hero__inner { animation-delay: 0.14s; }
        .dc-hero__dot { color: var(--dc-cyan); font-style: normal; }
        @keyframes dc-rise { from { transform: translateY(110%); } to { transform: translateY(0); } }

        .dc-tagline {
          font-family: var(--font-sans);
          font-size: 15px;
          line-height: 1.7;
          color: var(--text-secondary);
          max-width: 440px;
          opacity: 0;
          animation: dc-fade-up 0.8s ease 0.7s both;
        }
        .dc-tagline em {
          font-style: normal;
          color: #e7e3ec;
          font-weight: 500;
        }

        .dc-meta {
          display: flex;
          align-items: center;
          gap: 16px;
          font-family: var(--font-mono);
          font-size: 11px;
          letter-spacing: 0.18em;
          text-transform: uppercase;
          color: var(--text-muted);
          opacity: 0;
          animation: dc-fade-up 0.8s ease 0.85s both;
        }
        .dc-meta i { color: var(--border-strong); font-style: normal; }
        .dc-recdot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #ef4444;
          box-shadow: 0 0 10px rgba(239, 68, 68, 0.85);
          animation: dc-rec 1.6s ease-in-out infinite;
          flex-shrink: 0;
        }
        @keyframes dc-rec { 0%, 100% { opacity: 1; } 50% { opacity: 0.28; } }
        @keyframes dc-fade-up {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }

        /* 中：胶片片孔条 */
        .dc-strip {
          position: relative;
          overflow: hidden;
          background: linear-gradient(180deg, #070609, #050407);
          border-left: 1px solid rgba(255, 255, 255, 0.05);
          border-right: 1px solid rgba(255, 255, 255, 0.05);
          align-self: stretch;
        }
        .dc-strip::before,
        .dc-strip::after {
          content: '';
          position: absolute;
          top: 0;
          bottom: 0;
          width: 8px;
          background: repeating-linear-gradient(
            to bottom,
            rgba(255, 255, 255, 0.22) 0 10px,
            transparent 10px 22px
          );
          z-index: 2;
        }
        .dc-strip::before { left: 4px; }
        .dc-strip::after { right: 4px; }
        .dc-strip__reel {
          position: absolute;
          top: -40px;
          bottom: -40px;
          left: 18px;
          right: 18px;
          border-left: 1px solid rgba(255, 255, 255, 0.06);
          border-right: 1px solid rgba(255, 255, 255, 0.06);
          background-image: repeating-linear-gradient(
            to bottom,
            rgba(124, 58, 237, 0.14) 0 56px,
            rgba(110, 231, 240, 0.10) 56px 112px,
            rgba(232, 176, 90, 0.10) 112px 168px
          );
          background-size: 100% 168px;
          animation: dc-strip-advance 7s linear infinite;
        }
        @keyframes dc-strip-advance {
          from { background-position: 0 0; }
          to   { background-position: 0 -168px; }
        }

        .dc-access {
          align-self: center;
          margin: auto 6vw auto 0;
          width: min(440px, calc(125vw - 48px));
          position: relative;
          background: linear-gradient(180deg, rgba(26, 24, 32, 0.72), rgba(14, 13, 18, 0.74));
          backdrop-filter: blur(18px) saturate(140%);
          -webkit-backdrop-filter: blur(18px) saturate(140%);
          border: none;
          border-radius: 10px;
          box-shadow: 0 30px 80px -30px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.06);
          padding: 44px 40px 36px;
          opacity: 0;
          transform: translateY(18px);
          animation: dc-fade-up 0.85s cubic-bezier(0.22, 1, 0.36, 1) 0.6s both;
          font-family: var(--font-inner);
        }
        .dc-access * { font-family: var(--font-inner); }
        .dc-access::before {
          content: '';
          position: absolute;
          top: 0;
          left: 28px;
          right: 28px;
          height: 1px;
          background: linear-gradient(90deg, transparent, var(--dc-cyan), var(--accent), transparent);
          opacity: 0.5;
        }

        .dc-brand { display: flex; align-items: center; gap: 14px; }
        .dc-brand__mark {
          width: 44px;
          height: 44px;
          border-radius: 9px;
          background: linear-gradient(140deg, rgba(124, 58, 237, 0.22), rgba(110, 231, 240, 0.08));
          border: 1px solid rgba(124, 58, 237, 0.4);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
        }
        .dc-brand__title {
          font-family: var(--font-inner);
          font-size: 18px;
          font-weight: 700;
          letter-spacing: 0.01em;
          line-height: 1.2;
        }
        .dc-brand__sub {
          font-family: var(--font-inner);
          font-size: 10px;
          letter-spacing: 0.3em;
          text-transform: uppercase;
          color: var(--text-muted);
          margin-top: 3px;
        }

        .dc-access__label {
          margin: 26px 0 22px;
          display: flex;
          align-items: center;
          gap: 12px;
          font-family: var(--font-inner);
          font-size: 10px;
          letter-spacing: 0.34em;
          text-transform: uppercase;
          color: var(--text-muted);
        }
        .dc-access__label::after {
          content: '';
          flex: 1;
          height: 1px;
          background: linear-gradient(90deg, var(--border-strong), transparent);
        }

        .dc-field { position: relative; }
        .dc-field + .dc-field { margin-top: 22px; }
        .dc-field label {
          display: block;
          font-family: var(--font-inner);
          font-size: 10px;
          letter-spacing: 0.28em;
          text-transform: uppercase;
          color: var(--text-secondary);
          margin-bottom: 8px;
        }
        .dc-field input {
          width: 100%;
          background: transparent;
          border: none;
          border-bottom: 1px solid var(--border-strong);
          border-radius: 0;
          color: var(--text-primary);
          padding: 10px 0 10px 26px;
          font-size: 15px;
          font-family: inherit;
          outline: none;
          transition: border-color 0.25s ease, box-shadow 0.25s ease;
        }
        .dc-field input::placeholder { color: var(--text-muted); opacity: 0.7; }
        .dc-field input:focus { border-bottom-color: transparent; box-shadow: 0 8px 22px -16px rgba(124, 58, 237, 0.7); }
        .dc-field input:focus-visible { outline: none; box-shadow: 0 8px 22px -16px rgba(124, 58, 237, 0.7); }
        /* 自动填充：浏览器注入的浅黄底在深色卡片上突兀，覆盖为深色背景+浅色文字 */
        .dc-field input:-webkit-autofill,
        .dc-field input:-webkit-autofill:hover,
        .dc-field input:-webkit-autofill:focus {
          -webkit-text-fill-color: var(--text-primary);
          -webkit-box-shadow: 0 0 0 1000px rgba(18, 16, 24, 0.92) inset;
          box-shadow: 0 0 0 1000px rgba(18, 16, 24, 0.92) inset;
          transition: background-color 9999s ease-in-out 0s;
          caret-color: var(--text-primary);
        }
        .dc-field__icon {
          position: absolute;
          left: 0;
          bottom: 10px;
          color: var(--text-muted);
          transition: color 0.25s ease;
          pointer-events: none;
        }
        .dc-field:focus-within .dc-field__icon { color: var(--accent); }
        .dc-field::after {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          height: 1px;
          background: linear-gradient(90deg, var(--accent), var(--dc-cyan));
          transform: scaleX(0);
          transform-origin: left;
          transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .dc-field:focus-within::after { transform: scaleX(1); }

        .dc-submit {
          width: 100%;
          justify-content: center;
          height: 46px;
          margin-top: 28px;
          letter-spacing: 0.16em;
          font-weight: 600;
          border-radius: 8px;
          box-shadow: 0 12px 30px -10px rgba(124, 58, 237, 0.6);
        }

        .dc-error {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 9px 12px;
          background: var(--error-light);
          border: 1px solid rgba(239, 68, 68, 0.35);
          border-left: 2px solid var(--error);
          border-radius: 4px;
          color: var(--error);
          font-size: 13px;
          margin-bottom: 4px;
        }

        /* 响应式 */
        @media (max-width: 960px) {
          .dc-stage { overflow-y: auto; height: auto; min-height: 125vh; }
          .dc-grid {
            grid-template-columns: 1fr;
            grid-template-rows: auto auto;
          }
          .dc-strip { display: none; }
          .dc-editorial { padding: 11vh 8vw 3vh; max-width: none; gap: 18px; }
          .dc-access { margin: 0 6vw 9vh; width: auto; }
          .dc-hero { font-size: clamp(46px, 12vw, 76px) !important; }
          .dc-bar { height: 4vh; }
        }
        @media (max-width: 480px) {
          .dc-editorial { padding: 9vh 7vw 2vh; }
          .dc-access { margin: 0 5vw 7vh; padding: 30px 24px 26px; }
          .dc-tagline { font-size: 14px; }
        }

        @media (prefers-reduced-motion: reduce) {
          .dc-grain, .dc-flare__streak, .dc-flare__core, .dc-strip__reel, .dc-recdot { animation: none !important; }
          .dc-flare__core { opacity: 0; }
          .dc-flare__streak { opacity: 0.35; }
          .dc-bar--top, .dc-bar--bottom { transform: scaleY(1); }
          .dc-hero__inner { transform: translateY(0); }
          .dc-eyebrow, .dc-tagline, .dc-meta, .dc-access { opacity: 1; transform: none; }
        }
      `}</style>

      {/* 胶片颗粒 / 暗角 / 字幕黑边 / 镜头光晕 */}
      <div className="dc-grain" aria-hidden="true" />
      <div className="dc-vignette" aria-hidden="true" />
      <div className="dc-bar dc-bar--top" aria-hidden="true" />
      <div className="dc-bar dc-bar--bottom" aria-hidden="true" />
      <div className="dc-flare" aria-hidden="true">
        <div className="dc-flare__streak" />
        <div className="dc-flare__core" />
      </div>

      <div className="dc-grid">
        {/* 左：片头卡 */}
        <section className="dc-editorial">
          <div className="dc-eyebrow">
            AIGC FILM STUDIO <b>·</b> EST. 2026
          </div>
          <h2 className="dc-hero" aria-hidden="true">
            <span className="dc-hero__line"><span className="dc-hero__inner">Director&rsquo;s</span></span>
            <span className="dc-hero__line"><span className="dc-hero__inner">Cut<span className="dc-hero__dot">.</span></span></span>
          </h2>
          <p className="dc-tagline">
            <em>光影为帧，AI 为笔。</em><br />
            登入你的影视创作工坊，从一帧到一幕，皆由你执导。
          </p>
          <div className="dc-meta">
            <span className="dc-recdot" />
            REC <i>·</i> 00:00:01:24 <i>·</i> REEL 01
          </div>
        </section>

        {/* 中：胶片片孔条 */}
        <div className="dc-strip" aria-hidden="true">
          <div className="dc-strip__reel" />
        </div>

        {/* 右：准入面板 */}
        <section className="dc-access">
          {/* 屏幕阅读器可见的语义标题 */}
          <h1 style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }}>
            登录 — AIGC数字媒体创作实践平台
          </h1>

          <div className="dc-brand">
            <div className="dc-brand__mark">
              <Film size={22} color="var(--accent)" aria-hidden="true" />
            </div>
            <div>
              <div className="dc-brand__title">AIGC数字媒体创作实践平台</div>
              <div className="dc-brand__sub">AI FILM WORKSHOP</div>
            </div>
          </div>

          <div className="dc-access__label">ACCESS // 登录</div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
            {/* aria-live 区域 — 错误提示自动播报 */}
            <div aria-live="polite" aria-atomic="true">
              {error && (
                <div role="alert" className="dc-error" style={{ marginBottom: 16 }}>
                  <AlertCircle size={15} aria-hidden="true" />
                  {error}
                </div>
              )}
            </div>

            <div className="dc-field">
              <label htmlFor="login-username">用户名 / USERNAME</label>
              <span className="dc-field__icon" aria-hidden="true"><User size={16} /></span>
              <input
                id="login-username"
                name="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="请输入用户名…"
                autoComplete="username"
                autoFocus
              />
            </div>

            <div className="dc-field">
              <label htmlFor="login-password">密码 / PASSCODE</label>
              <span className="dc-field__icon" aria-hidden="true"><Lock size={16} /></span>
              <input
                id="login-password"
                name="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入密码…"
                autoComplete="current-password"
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary ws-shine dc-submit"
              disabled={loading}
            >
              {loading ? <Loader2 size={16} className="spinner" style={{ animation: 'spin 0.6s linear infinite' }} aria-hidden="true" /> : null}
              {loading ? '登录中…' : '进入平台'}
            </button>
          </form>
        </section>
      </div>
    </div>
  )
}
