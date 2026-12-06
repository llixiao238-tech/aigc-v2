import { useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Film, FolderOpen, LogOut, Shield, GraduationCap, Settings, Sun, Moon, AlertTriangle, Sparkles } from 'lucide-react'
import { useAuth } from '../stores/auth'
import { getStoredTheme, setTheme, type ThemeMode } from '../lib/theme'
import PillNav from './PillNav'

/* BrandText - 编辑风逐字滑入动画 */
function BrandText({ text }: { text: string }) {
  const chars = Array.from(text)
  return (
    <span
      className="brand-text"
      style={{
        display: 'inline-flex',
        overflow: 'hidden',
        position: 'relative',
        lineHeight: 1.2,
      }}
    >
      <AnimatePresence mode="popLayout">
        {chars.map((ch, i) => (
          <motion.span
            key={`${text}-${i}`}
            initial={{ y: '1.1em', opacity: 0, filter: 'blur(6px)' }}
            animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }}
            exit={{ y: '-1.1em', opacity: 0, filter: 'blur(6px)' }}
            transition={{
              duration: 0.42,
              delay: i * 0.028,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              display: 'inline-block',
              whiteSpace: 'pre',
              background: 'var(--brand-gradient)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              color: 'transparent',
              backgroundSize: '220% 100%',
            }}
          >
            {ch === ' ' ? '\u00A0' : ch}
          </motion.span>
        ))}
      </AnimatePresence>
    </span>
  )
}

// 影视漫剧导航项 —— 按角色渲染个人域与治理平面入口
function getWorkshopNavItems(role: string | null) {
  const base = [
    { path: '/workshop', label: '创作工坊', icon: <FolderOpen size={16} aria-hidden="true" /> },
    { path: '/library', label: '资产库', icon: <Film size={16} aria-hidden="true" /> },
    { path: '/skills', label: '技能库', icon: <Sparkles size={16} aria-hidden="true" /> },
  ]
  if (role === 'STUDENT') {
    return [
      ...base,
      { path: '/courses', label: '我的课程', icon: <GraduationCap size={16} aria-hidden="true" /> },
      { path: '/settings', label: '设置', icon: <Settings size={16} aria-hidden="true" /> },
    ]
  }
  if (role === 'TEACHER') {
    return [
      ...base,
      { path: '/settings', label: '设置', icon: <Settings size={16} aria-hidden="true" /> },
      { path: '/teach', label: '教学工作台', icon: <Shield size={16} aria-hidden="true" /> },
    ]
  }
  if (role === 'ADMIN') {
    return [
      ...base,
      { path: '/settings', label: '设置', icon: <Settings size={16} aria-hidden="true" /> },
      { path: '/console', label: '平台控制台', icon: <Shield size={16} aria-hidden="true" /> },
    ]
  }
  return base
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { logout, role, passwordResetRequired } = useAuth()
  const [theme, setThemeState] = useState<ThemeMode>(getStoredTheme)
  const [pwdBannerHidden, setPwdBannerHidden] = useState(false)

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  // 主题切换：写入 localStorage 并应用到 <html data-theme>
  useEffect(() => {
    setTheme(theme)
  }, [theme])

  const toggleTheme = () => setThemeState((t) => (t === 'dark' ? 'light' : 'dark'))

  // 分镜工作台与新版项目工作台隐藏全局导航栏，让工作界面占满屏幕
  const hideNav =
    location.pathname.includes('/episode/') ||
    location.pathname.includes('/episodes/') ||
    location.pathname.includes('/workspace')

  const navItems = getWorkshopNavItems(role)
  const brandHref = '/workshop'
  const brandIcon = <Film size={24} color="var(--accent)" aria-hidden="true" />
  const brandText = 'AIGC 影视创作平台'

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Skip link — 无障碍键盘导航 */}
      <a href="#main-content" className="skip-link">
        跳转到主要内容
      </a>

      {!hideNav && (
        /* Top Nav — 三段式：左品牌 · 中间胶囊导航 · 右侧登出 */
        <header
          className="app-header"
          style={{
            height: 68,
            minHeight: 68,
            background: 'var(--bg-secondary)',
            borderBottom: '1px solid var(--border-default)',
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
            alignItems: 'center',
            gap: 16,
          }}
        >
          {/* Left — Brand */}
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <a
              href={brandHref}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                textDecoration: 'none',
              }}
            >
              {brandIcon}
              <BrandText text={brandText} />
            </a>
          </div>

          {/* Center — Pill Nav */}
          <PillNav
            items={navItems.map((it) => ({
              label: it.label,
              href: it.path,
              icon: it.icon,
            }))}
            activeHref={location.pathname}
          />

          {/* Right — 日夜切换 · 登出 */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10 }}>
            <button
              className="btn btn-ghost"
              onClick={toggleTheme}
              title={theme === 'dark' ? '切换到白天模式' : '切换到夜间模式'}
              aria-label={theme === 'dark' ? '切换到白天模式' : '切换到夜间模式'}
              style={{ gap: 6 }}
            >
              {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
              {theme === 'dark' ? '白天' : '夜间'}
            </button>
            <button className="btn btn-ghost" onClick={handleLogout} style={{ gap: 6 }}>
              <LogOut size={16} aria-hidden="true" />
              登出
            </button>
          </div>
        </header>
      )}

      {!hideNav && passwordResetRequired && !pwdBannerHidden && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '9px 40px',
            background: 'var(--warning-light)',
            borderBottom: '1px solid rgba(245,158,11,0.35)',
            color: 'var(--text-primary)',
            fontSize: 13,
            flexShrink: 0,
          }}
        >
          <AlertTriangle size={15} color="#f59e0b" aria-hidden="true" />
          <span>当前账号仍在使用初始密码，存在安全风险，建议立即修改。</span>
          <button
            className="btn btn-ghost"
            style={{ height: 26, padding: '0 10px', fontSize: 12.5, color: 'var(--accent)' }}
            onClick={() => navigate('/settings/security')}
          >
            去修改
          </button>
          <button
            className="btn btn-ghost"
            style={{ marginLeft: 'auto', height: 26, padding: '0 10px', fontSize: 12.5 }}
            onClick={() => setPwdBannerHidden(true)}
          >
            稍后
          </button>
        </div>
      )}

      {/* Content */}
      <main id="main-content" style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>{children}</main>
    </div>
  )
}
