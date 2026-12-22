import { useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useAuth } from '../stores/auth'
import { applyTheme } from '../lib/theme'
import { isAuthOverlayRoute, isCinemaRoute, shouldHideNav } from '../routeLoaders'
import AppSidebar from './AppSidebar'

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthed, passwordResetRequired } = useAuth()
  const [pwdBannerHidden, setPwdBannerHidden] = useState(false)

  // 全平台锁定暗房模式
  useEffect(() => {
    applyTheme('dark')
  }, [])

  // 项目详情工作台与分镜导演台保持全屏沉浸画布（仅已登录态隐藏主侧边栏）
  const hideNav = shouldHideNav(location.pathname, isAuthed)

  const isCinema = isCinemaRoute(location.pathname, isAuthed)

  const isAuthOverlay = isAuthOverlayRoute(location.pathname, isAuthed)

  return (
    <div className="app-shell">
      {/* Skip link — 无障碍键盘导航 */}
      <a href="#main-content" className="skip-link">
        跳转到主要内容
      </a>

      {/* 全平台统一左侧无墙浮岛导航标尺（画廊 / 画布 / 个性化 + 底部账号浮层） */}
      {!hideNav && <AppSidebar isCinema={isCinema} isAuthOverlay={isAuthOverlay} />}

      {/* 右侧主内容列 */}
      <div className="app-main-col">
        {!hideNav && !isCinema && isAuthed && passwordResetRequired && !pwdBannerHidden && (
          <div
            role="status"
            className="app-pwd-banner"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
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
