import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  FolderOpen,
  GraduationCap,
  Layers,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Settings,
  Shield,
  Sun,
  User,
  X,
} from 'lucide-react'
import { useAuth } from '../stores/auth'
import type { ThemeMode } from '../lib/theme'
import './AppSidebar.css'

interface AppSidebarProps {
  theme: ThemeMode
  onToggleTheme: () => void
  /** 当前页面是否为暗房电影画布（/home） */
  isCinema?: boolean
}

const ROLE_LABELS: Record<string, string> = {
  ADMIN: '平台管理员',
  TEACHER: '教师',
  STUDENT: '创作者 · 学生',
}

/** 平台标志性薄荷青小球标识（与工作台 DirectorClapperMascot 同源） */
function PlatformEmblem({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ display: 'block' }}>
      <circle cx="16" cy="16" r="14" fill="#4bb8a9" />
      <rect x="12.5" y="10" width="2.8" height="7" rx="1.4" fill="#ffffff" transform="rotate(-14 13.9 13.5)" />
      <rect x="18.6" y="8.9" width="2.8" height="7" rx="1.4" fill="#ffffff" transform="rotate(-14 20 12.4)" />
    </svg>
  )
}

/**
 * 全平台统一左侧导航栏（参考 Pika Video Studio 侧边导航）：
 * - 顶部：平台标徽（回首页）
 * - 主导航：首页（/home）、项目（/workshop）、资产（/library，含技能库 /skills）
 * - 底部：日夜主题切换 + 用户头像入口（点击展开二级菜单：设置、角色入口、退出/登录）
 */
export default function AppSidebar({ theme, onToggleTheme, isCinema = false }: AppSidebarProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthed, username, role, passwordResetRequired, logout } = useAuth()

  const railRef = useRef<HTMLElement>(null)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const pathname = location.pathname
  const isHomeActive = pathname === '/home' || pathname === '/'
  const isProjectsActive = pathname.startsWith('/workshop')
  const isAssetsActive = pathname.startsWith('/library') || pathname.startsWith('/skills')
  const isUserRouteActive =
    pathname.startsWith('/settings') ||
    pathname.startsWith('/courses') ||
    pathname.startsWith('/teach') ||
    pathname.startsWith('/console')

  const navItems = [
    {
      id: 'home',
      label: '首页',
      tooltip: '首页 · 灵感片库与导演台',
      path: '/home',
      active: isHomeActive,
      icon: LayoutGrid,
    },
    {
      id: 'projects',
      label: '项目',
      tooltip: '项目 · 创作工坊与剧集管理',
      path: '/workshop',
      active: isProjectsActive,
      icon: FolderOpen,
    },
    {
      id: 'assets',
      label: '资产',
      tooltip: '资产 · 素材、成品与技能库',
      path: '/library',
      active: isAssetsActive,
      icon: Layers,
    },
  ]

  // 路由切换时自动关闭菜单
  useEffect(() => {
    setUserMenuOpen(false)
    setMobileMenuOpen(false)
  }, [pathname])

  // 点击外部或按 Escape 关闭用户二级菜单
  useEffect(() => {
    if (!userMenuOpen && !mobileMenuOpen) return
    const onMouseDown = (e: MouseEvent) => {
      if (userMenuOpen && railRef.current && !railRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false)
        setMobileMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [userMenuOpen, mobileMenuOpen])

  const goTo = (targetPath: string) => {
    setUserMenuOpen(false)
    setMobileMenuOpen(false)
    if (!isAuthed && targetPath !== '/home' && targetPath !== '/login') {
      navigate(`/login?redirect=${encodeURIComponent(targetPath)}`)
      return
    }
    navigate(targetPath)
  }

  const handleLogout = () => {
    setUserMenuOpen(false)
    setMobileMenuOpen(false)
    logout()
    navigate('/login')
  }

  const displayName = isAuthed ? username || '创作者' : '访客预览'
  const roleLabel = isAuthed ? (role ? ROLE_LABELS[role] || role : '已登录') : '未登录 · 点击登录'
  const monogram = isAuthed && username ? username.trim().slice(0, 1).toUpperCase() : ''

  const ActiveNavIcon = navItems.find((item) => item.active)?.icon || LayoutGrid

  return (
    <>
      {/* ==================== 桌面端：左侧极简图标导航轨 ==================== */}
      <nav
        ref={railRef}
        className={`as-rail ${isCinema ? 'is-cinema' : ''}`}
        aria-label="主导航"
      >
        {/* 顶部品牌标徽 */}
        <div className="as-brand-wrap">
          <button
            type="button"
            className="as-brand-btn"
            aria-label="返回 AIGC 影视创作平台首页"
            onClick={() => goTo('/home')}
          >
            <PlatformEmblem size={28} />
          </button>
          <span className="as-tooltip" role="tooltip">
            AIGC 影视创作平台
          </span>
        </div>

        {/* 核心导航项：首页 / 项目 / 资产（含技能） */}
        <div className="as-nav">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <div key={item.id} className="as-nav-item-wrap">
                <button
                  type="button"
                  className={`as-nav-btn ${item.active ? 'is-active' : ''}`}
                  aria-current={item.active ? 'page' : undefined}
                  aria-label={item.label}
                  onClick={() => goTo(item.path)}
                >
                  <span className="as-nav-icon-box">
                    <Icon size={18} strokeWidth={item.active ? 2.15 : 1.85} aria-hidden="true" />
                  </span>
                  <span className="as-nav-label">{item.label}</span>
                </button>
                <span className="as-tooltip" role="tooltip">
                  {item.tooltip}
                </span>
              </div>
            )
          })}
        </div>

        {/* 底部工具区 & 用户二级菜单触发器 */}
        <div className="as-bottom">
          <span className="as-divider" aria-hidden="true" />

          <div className="as-util-wrap">
            <button
              type="button"
              className="as-util-btn"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? '切换到白天模式' : '切换到夜间模式'}
            >
              {theme === 'dark' ? (
                <Sun size={17} strokeWidth={1.85} aria-hidden="true" />
              ) : (
                <Moon size={17} strokeWidth={1.85} aria-hidden="true" />
              )}
            </button>
            <span className="as-tooltip" role="tooltip">
              {theme === 'dark' ? '切换白天模式' : '切换夜间模式'}
            </span>
          </div>

          <div className="as-util-wrap">
            <button
              type="button"
              className={`as-user-btn ${userMenuOpen ? 'is-open' : ''} ${isUserRouteActive ? 'is-route-active' : ''}`}
              onClick={() => setUserMenuOpen((prev) => !prev)}
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              aria-label="打开用户菜单与设置"
            >
              {monogram ? (
                <span className="as-user-monogram">{monogram}</span>
              ) : (
                <User size={17} strokeWidth={1.9} aria-hidden="true" />
              )}
              {isAuthed && passwordResetRequired && (
                <span className="as-alert-dot" title="建议修改初始密码" />
              )}
            </button>
            {!userMenuOpen && (
              <span className="as-tooltip" role="tooltip">
                {isAuthed ? `${displayName} · 设置与账号` : '账号与设置'}
              </span>
            )}
          </div>
        </div>

        {/* ==================== 底部用户二级菜单（Popover） ==================== */}
        <AnimatePresence>
          {userMenuOpen && (
            <motion.div
              key="user-secondary-menu"
              className="as-user-menu"
              role="menu"
              aria-label="用户与设置菜单"
              initial={{ opacity: 0, x: -6, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -5, scale: 0.98 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="as-um-head">
                <div className="as-um-avatar">
                  {monogram || <User size={16} strokeWidth={1.9} />}
                </div>
                <div className="as-um-meta">
                  <div className="as-um-name">{displayName}</div>
                  <div className="as-um-role">{roleLabel}</div>
                </div>
              </div>

              <div className="as-um-sep" />

              {/* 设置（放入用户二级菜单） */}
              <button
                type="button"
                role="menuitem"
                className={`as-um-item ${pathname.startsWith('/settings') ? 'is-active' : ''}`}
                onClick={() => goTo('/settings')}
              >
                <Settings size={15} strokeWidth={1.9} aria-hidden="true" />
                <span>设置</span>
                {isAuthed && passwordResetRequired ? (
                  <span className="as-um-warn-pill">需改密</span>
                ) : (
                  <span className="as-um-item-sub">积分 · 模型 · 安全</span>
                )}
              </button>

              {isAuthed && role === 'STUDENT' && (
                <button
                  type="button"
                  role="menuitem"
                  className={`as-um-item ${pathname.startsWith('/courses') ? 'is-active' : ''}`}
                  onClick={() => goTo('/courses')}
                >
                  <GraduationCap size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>我的课程</span>
                </button>
              )}

              {isAuthed && (role === 'TEACHER' || role === 'ADMIN') && (
                <button
                  type="button"
                  role="menuitem"
                  className={`as-um-item ${pathname.startsWith('/teach') ? 'is-active' : ''}`}
                  onClick={() => goTo('/teach')}
                >
                  <Shield size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>教学工作台</span>
                </button>
              )}

              {isAuthed && role === 'ADMIN' && (
                <button
                  type="button"
                  role="menuitem"
                  className={`as-um-item ${pathname.startsWith('/console') ? 'is-active' : ''}`}
                  onClick={() => goTo('/console')}
                >
                  <Shield size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>平台控制台</span>
                </button>
              )}

              <div className="as-um-sep" />

              <button
                type="button"
                role="menuitem"
                className="as-um-item"
                onClick={onToggleTheme}
              >
                {theme === 'dark' ? (
                  <Sun size={15} strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <Moon size={15} strokeWidth={1.9} aria-hidden="true" />
                )}
                <span>外观主题</span>
                <span className="as-um-item-sub">{theme === 'dark' ? '夜间' : '白天'}</span>
              </button>

              <div className="as-um-sep" />

              {isAuthed ? (
                <button
                  type="button"
                  role="menuitem"
                  className="as-um-item is-danger"
                  onClick={handleLogout}
                >
                  <LogOut size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>退出登录</span>
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className="as-um-login-btn"
                  onClick={() => goTo('/login')}
                >
                  <LogIn size={14} strokeWidth={2.1} aria-hidden="true" />
                  <span>登录进入全部功能</span>
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      {/* ==================== 移动端：顶部菜单胶囊与下拉导航面板 ==================== */}
      <div className={`as-mobile-bar ${isCinema ? 'is-cinema' : 'is-standard'}`}>
        <button
          type="button"
          className="as-mob-pill-btn"
          aria-label="打开导航菜单"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen(true)}
        >
          <ActiveNavIcon size={15} strokeWidth={2.1} aria-hidden="true" />
          <Menu size={15} strokeWidth={2} aria-hidden="true" />
        </button>

        {!isCinema && (
          <button
            type="button"
            className="as-mob-pill-btn"
            aria-label="打开用户菜单"
            onClick={() => setMobileMenuOpen(true)}
          >
            <User size={14} strokeWidth={2} aria-hidden="true" />
            <span>{displayName}</span>
          </button>
        )}
      </div>

      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.div
              key="mob-backdrop"
              className="as-mobile-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.div
              key="mob-sheet"
              className={`as-mobile-sheet ${isCinema ? 'is-cinema' : ''}`}
              role="dialog"
              aria-label="移动导航菜单"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="as-ms-head">
                <span className="as-ms-brand">
                  <PlatformEmblem size={24} />
                  <span>AIGC 影视创作平台</span>
                </span>
                <button
                  type="button"
                  className="as-ms-close"
                  aria-label="关闭导航菜单"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="as-ms-list">
                {navItems.map((item) => {
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`as-ms-link ${item.active ? 'is-active' : ''}`}
                      onClick={() => goTo(item.path)}
                    >
                      <Icon size={17} strokeWidth={2} aria-hidden="true" />
                      <span>{item.label}</span>
                      {item.id === 'assets' && (
                        <span style={{ marginLeft: 'auto', fontSize: 11, opacity: 0.65 }}>
                          素材 · 成品 · 技能
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              <div className="as-ms-sep" />

              <div className="as-ms-list">
                <button
                  type="button"
                  className={`as-ms-link ${pathname.startsWith('/settings') ? 'is-active' : ''}`}
                  onClick={() => goTo('/settings')}
                >
                  <Settings size={17} strokeWidth={1.9} aria-hidden="true" />
                  <span>设置</span>
                </button>

                {isAuthed && role === 'STUDENT' && (
                  <button
                    type="button"
                    className={`as-ms-link ${pathname.startsWith('/courses') ? 'is-active' : ''}`}
                    onClick={() => goTo('/courses')}
                  >
                    <GraduationCap size={17} strokeWidth={1.9} aria-hidden="true" />
                    <span>我的课程</span>
                  </button>
                )}

                {isAuthed && (role === 'TEACHER' || role === 'ADMIN') && (
                  <button
                    type="button"
                    className={`as-ms-link ${pathname.startsWith('/teach') ? 'is-active' : ''}`}
                    onClick={() => goTo('/teach')}
                  >
                    <Shield size={17} strokeWidth={1.9} aria-hidden="true" />
                    <span>教学工作台</span>
                  </button>
                )}

                {isAuthed && role === 'ADMIN' && (
                  <button
                    type="button"
                    className={`as-ms-link ${pathname.startsWith('/console') ? 'is-active' : ''}`}
                    onClick={() => goTo('/console')}
                  >
                    <Shield size={17} strokeWidth={1.9} aria-hidden="true" />
                    <span>平台控制台</span>
                  </button>
                )}

                <button type="button" className="as-ms-link" onClick={onToggleTheme}>
                  {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
                  <span>{theme === 'dark' ? '切换白天模式' : '切换夜间模式'}</span>
                </button>

                {isAuthed ? (
                  <button
                    type="button"
                    className="as-ms-link"
                    style={{ color: '#f87171' }}
                    onClick={handleLogout}
                  >
                    <LogOut size={17} />
                    <span>退出登录（{displayName}）</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="as-ms-link is-active"
                    onClick={() => goTo('/login')}
                  >
                    <LogIn size={17} />
                    <span>登录账号</span>
                  </button>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
