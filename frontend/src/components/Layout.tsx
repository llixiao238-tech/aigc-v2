import { useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useAuth } from '../stores/auth'
import { getStoredTheme, setTheme, type ThemeMode } from '../lib/theme'
import AppSidebar from './AppSidebar'

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthed, passwordResetRequired } = useAuth()
  const [theme, setThemeState] = useState<ThemeMode>(getStoredTheme)
  const [pwdBannerHidden, setPwdBannerHidden] = useState(false)

  // 主题切换：写入 localStorage 并应用到 <html data-theme>
  useEffect(() => {
    setTheme(theme)
  }, [theme])

  const toggleTheme = () => setThemeState((t) => (t === 'dark' ? 'light' : 'dark'))

  // 项目详情工作台与分镜导演台保持全屏沉浸画布（自身顶栏带有「← 项目」返回入口）
  const hideNav =
    /^\/workshop\/[^/]+/.test(location.pathname) ||
    location.pathname.includes('/episode/') ||
    location.pathname.includes('/episodes/') ||
    location.pathname.includes('/workspace')

  const isCinema =
    location.pathname === '/home' ||
    location.pathname === '/' ||
    location.pathname === '/workshop' ||
    location.pathname === '/workshop/'

  return (
    <div className="app-shell">
      {/* Skip link — 无障碍键盘导航 */}
      <a href="#main-content" className="skip-link">
        跳转到主要内容
      </a>

      {/* 全平台统一左侧边导航栏（首页 / 项目 / 资产含技能 + 底部用户二级菜单） */}
      {!hideNav && (
        <AppSidebar theme={theme} onToggleTheme={toggleTheme} isCinema={isCinema} />
      )}

      {/* 右侧主内容列 */}
      <div className="app-main-col">
        {!hideNav && !isCinema && isAuthed && passwordResetRequired && !pwdBannerHidden && (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '9px 24px',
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
              type="button"
              className="btn btn-ghost"
              style={{ height: 26, padding: '0 10px', fontSize: 12.5, color: 'var(--accent)' }}
              onClick={() => navigate('/settings/security')}
            >
              去修改
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginLeft: 'auto', height: 26, padding: '0 10px', fontSize: 12.5 }}
              onClick={() => setPwdBannerHidden(true)}
            >
              稍后
            </button>
          </div>
        )}

        <main id="main-content" style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          {children}
        </main>
      </div>
    </div>
  )
}
