import { useEffect, useId, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { LogIn, LogOut, Menu, Settings, User, X } from 'lucide-react'
import { useAuth } from '../stores/auth'
import { preloadRoute } from '../routeLoaders'
import './AppSidebar.css'

interface AppSidebarProps {
  /** 当前页面是否为纯黑影院暗房（/home、/workshop） */
  isCinema?: boolean
  /** 登录页全屏叠浮态：仅保留居中三页切换胶囊悬浮于登录页背景上方 */
  isAuthOverlay?: boolean
}

type NavSpaceId = 'gallery' | 'canvas' | 'personalization'

interface SculptedIconProps {
  active?: boolean
  size?: number
}

/**
 * flow 静态形象徽标（珍珠白 3D 雕塑球体 + 标志性 -12deg 微斜黑曜石双眸）
 * 与登录页 flow 形象 1:1 同源，保持沉静无动画的静态雕塑感
 */
function FlowEmblem({ size = 32 }: { size?: number }) {
  const uid = useId().replace(/:/g, '')
  const domeGradId = `flow-mascot-dome-${uid}`

  return (
    <svg
      width={size}
      height={size}
      viewBox="-36 -36 72 72"
      aria-hidden="true"
      className="as-emblem-svg"
    >
      <defs>
        <radialGradient id={domeGradId} cx="35%" cy="26%" r="74%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="58%" stopColor="#f0f0f5" />
          <stop offset="100%" stopColor="#c4c4d0" />
        </radialGradient>
      </defs>

      <circle cx="0" cy="0" r="30.5" fill={`url(#${domeGradId})`} />
      <g transform="translate(1.2, -0.6)">
        <rect
          x="-9.4"
          y="-8.4"
          width="6.4"
          height="16.4"
          rx="3.2"
          fill="#09090b"
          transform="rotate(-12 -6.2 -0.2)"
        />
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
    </svg>
  )
}

/** 雕塑感几何图标：画廊（双叠超椭圆影院画幅） */
function GalleryIcon({ active = false, size = 20 }: SculptedIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      {/* 后景叠层画框 */}
      <rect
        x="6.6"
        y="3.8"
        width="13.8"
        height="10.8"
        rx="3.2"
        stroke="currentColor"
        strokeWidth={active ? 1.7 : 1.55}
        strokeOpacity={active ? 0.42 : 0.36}
      />
      {/* 前景主画幅 */}
      {active ? (
        <>
          <rect
            x="3.6"
            y="7.6"
            width="14.2"
            height="11.6"
            rx="3.4"
            fill="currentColor"
          />
          <circle cx="10.7" cy="13.4" r="2.1" fill="#ffffff" />
        </>
      ) : (
        <>
          <rect
            x="3.6"
            y="7.6"
            width="14.2"
            height="11.6"
            rx="3.4"
            fill="rgba(255,255,255,0.04)"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <circle cx="10.7" cy="13.4" r="1.8" fill="currentColor" />
        </>
      )}
    </svg>
  )
}

/** 雕塑感几何图标：画布（空间节点与流体连线） */
function CanvasIcon({ active = false, size = 20 }: SculptedIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M10.4 7.8 C14.6 7.8 9.4 16.2 13.6 16.2"
        stroke="currentColor"
        strokeWidth={active ? 2 : 1.75}
        strokeLinecap="round"
        strokeOpacity={active ? 0.9 : 0.72}
      />
      {active ? (
        <>
          <rect x="3.5" y="4.1" width="7.2" height="7.2" rx="2.4" fill="currentColor" />
          <rect x="13.3" y="12.7" width="7.2" height="7.2" rx="2.4" fill="currentColor" />
          <circle cx="17.8" cy="6.2" r="1.65" fill="currentColor" fillOpacity="0.45" />
          <circle cx="6.2" cy="17.8" r="1.65" fill="currentColor" fillOpacity="0.45" />
        </>
      ) : (
        <>
          <rect
            x="3.5"
            y="4.1"
            width="7.2"
            height="7.2"
            rx="2.4"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <rect
            x="13.3"
            y="12.7"
            width="7.2"
            height="7.2"
            rx="2.4"
            stroke="currentColor"
            strokeWidth="1.75"
          />
          <circle cx="17.8" cy="6.2" r="1.45" fill="currentColor" fillOpacity="0.48" />
          <circle cx="6.2" cy="17.8" r="1.45" fill="currentColor" fillOpacity="0.48" />
        </>
      )}
    </svg>
  )
}

/** 雕塑感几何图标：个性化（三态轨道与共振核芯） */
function PersonalizationIcon({ active = false, size = 20 }: SculptedIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      {/* 外轨道双弧 */}
      <path
        d="M5.4 14.6 A7.2 7.2 0 0 1 14.8 5.4"
        stroke="currentColor"
        strokeWidth={active ? 1.95 : 1.7}
        strokeLinecap="round"
        strokeOpacity={active ? 0.92 : 0.78}
      />
      <path
        d="M18.6 9.4 A7.2 7.2 0 0 1 9.2 18.6"
        stroke="currentColor"
        strokeWidth={active ? 1.95 : 1.7}
        strokeLinecap="round"
        strokeOpacity={active ? 0.52 : 0.44}
      />
      {/* 轨道伴星 */}
      <circle
        cx="18.1"
        cy="6.1"
        r={active ? 1.75 : 1.55}
        fill="currentColor"
      />
      {/* 核心珠 */}
      <circle
        cx="12"
        cy="12"
        r={active ? 3.55 : 2.9}
        fill={active ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={active ? 0 : 1.8}
      />
    </svg>
  )
}

/**
 * flow 全平台无墙暗房 · 建筑浮岛标尺侧边栏（Direction A）：
 * - 顶部独立浮岛：flow 雕塑单色光学球（随空间微变）
 * - 居中建筑浮岛：画廊（/home）/ 画布（/workshop）/ 个性化（/library）
 *   · 10° 微斜切纯白液态滑块 + 左侧磁性水银光学游标 + 悬停无框字排浮现
 * - 底部独立浮岛：纯黑白账号印记（二级菜单仅留「设置」与「退出登录」/ 未登录为「登录」）
 */
export default function AppSidebar({
  isCinema = false,
  isAuthOverlay = false,
}: AppSidebarProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthed, username, passwordResetRequired, logout } = useAuth()

  const railRef = useRef<HTMLElement>(null)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [hoveredNavIndex, setHoveredNavIndex] = useState<number | null>(null)
  const [bladeFocused, setBladeFocused] = useState(false)

  const pathname = location.pathname
  const isGalleryActive = pathname === '/home' || pathname === '/'
  const isCanvasActive = pathname.startsWith('/workshop')
  const isPersonalizationActive =
    pathname.startsWith('/library') || pathname.startsWith('/skills')
  const isSettingsActive = pathname.startsWith('/settings')
  const isAccountActive =
    isSettingsActive ||
    (!isAuthed && (pathname === '/login' || pathname === '/register'))

  const navItems: {
    id: NavSpaceId
    label: string
    path: string
    active: boolean
    icon: (props: SculptedIconProps) => JSX.Element
  }[] = [
    {
      id: 'gallery',
      label: '画廊',
      path: '/home',
      active: isGalleryActive,
      icon: GalleryIcon,
    },
    {
      id: 'canvas',
      label: '画布',
      path: '/workshop',
      active: isCanvasActive,
      icon: CanvasIcon,
    },
    {
      id: 'personalization',
      label: '个性化',
      path: '/library',
      active: isPersonalizationActive,
      icon: PersonalizationIcon,
    },
  ]

  const activeIndex = navItems.findIndex((item) => item.active)

  const bladeRevealed = hoveredNavIndex !== null || bladeFocused
  const needleIndex = hoveredNavIndex !== null ? hoveredNavIndex : activeIndex
  const lastNeedleIndexRef = useRef<number>(0)
  if (needleIndex >= 0) {
    lastNeedleIndexRef.current = needleIndex
  }
  const needleY = (needleIndex >= 0 ? needleIndex : lastNeedleIndexRef.current) * 48 + 20

  // 路由切换时仅收起弹出菜单，保留悬停/聚焦状态以避免右侧标签闪烁
  useEffect(() => {
    setUserMenuOpen(false)
    setMobileMenuOpen(false)
  }, [pathname])

  // 点击外部或按 Escape 关闭弹出菜单
  useEffect(() => {
    if (!userMenuOpen && !mobileMenuOpen) return
    const onMouseDown = (e: MouseEvent) => {
      if (
        userMenuOpen &&
        railRef.current &&
        !railRef.current.contains(e.target as Node)
      ) {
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
    preloadRoute(targetPath)
    const current = location.pathname + location.search
    if (current === targetPath || (targetPath === '/home' && location.pathname === '/')) {
      return
    }
    navigate(targetPath)
  }

  const handleLogout = () => {
    setUserMenuOpen(false)
    setMobileMenuOpen(false)
    logout()
    navigate('/home')
  }

  const displayName = isAuthed ? username || '创作者' : '访客'
  const monogram =
    isAuthed && username ? username.trim().slice(0, 1).toUpperCase() : ''

  return (
    <>
      {/* ==================== 桌面端：无墙暗房 · 三段式建筑浮岛标尺 ==================== */}
      <nav
        ref={railRef}
        className={`as-rail ${isCinema ? 'is-cinema' : ''} ${
          isAuthOverlay ? 'is-auth-overlay' : ''
        }`}
        aria-label="主导航"
      >
        {/* 顶部浮岛：静态 flow 形象（悬停气泡「介绍」，点击跳转落地页） */}
        <div
          className="as-top-island"
          aria-hidden={isAuthOverlay || undefined}
        >
          <button
            type="button"
            className="as-brand-btn"
            aria-label="flow 介绍"
            tabIndex={isAuthOverlay ? -1 : undefined}
            onClick={() => {
              window.location.assign('/landing/')
            }}
          >
            <FlowEmblem size={32} />
          </button>
          <span className="as-brand-bubble" aria-hidden="true">
            介绍
          </span>
        </div>

        {/* 居中浮岛：建筑标尺（画廊 / 画布 / 个性化） */}
        <div
          className={`as-blade ${bladeRevealed ? 'is-revealed' : ''}`}
          onMouseLeave={() => setHoveredNavIndex(null)}
          onFocus={() => setBladeFocused(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setBladeFocused(false)
            }
          }}
        >
          {/* 左侧外缘磁性水银游标：slot 高度 42px + gap 6px = 48px，top padding 6px，游标高 14px → y = idx * 48 + 20 */}
          <motion.span
            className="as-blade-needle"
            aria-hidden="true"
            initial={false}
            animate={{
              y: needleY,
              opacity:
                needleIndex < 0 ? 0 : hoveredNavIndex !== null ? 0.96 : 0.42,
              scaleY: hoveredNavIndex !== null ? 1.2 : 0.85,
            }}
            transition={{
              type: 'spring',
              stiffness: 420,
              damping: 32,
              mass: 0.68,
            }}
          />

          <div className="as-blade-slots">
            {/* 悬停幽灵滑块（确定性 CSS px 位移，规避 body zoom 对 layoutId FLIP 的缩放失真） */}
            <AnimatePresence>
              {hoveredNavIndex !== null && (
                <motion.span
                  key="as-hover-pill"
                  className="as-hover-pill"
                  aria-hidden="true"
                  initial={{
                    y: hoveredNavIndex * 48 + 1,
                    opacity: 0,
                    scale: 0.92,
                  }}
                  animate={{
                    y: hoveredNavIndex * 48 + 1,
                    opacity: hoveredNavIndex === activeIndex ? 0 : 1,
                    scale: 1,
                  }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={{
                    y: {
                      type: 'spring',
                      stiffness: 460,
                      damping: 34,
                      mass: 0.65,
                    },
                    opacity: { duration: 0.14 },
                    scale: { duration: 0.16 },
                  }}
                />
              )}
            </AnimatePresence>

            {/* 激活态建筑微斜切纯白滑块（纯确定性 y 弹簧，零 FLIP 失真） */}
            <AnimatePresence>
              {activeIndex >= 0 && (
                <motion.span
                  key="as-active-pill"
                  className="as-active-pill"
                  aria-hidden="true"
                  initial={{
                    y: activeIndex * 48 + 1,
                    opacity: 0,
                    scale: 0.78,
                  }}
                  animate={{
                    y: activeIndex * 48 + 1,
                    opacity: 1,
                    scale: 1,
                  }}
                  exit={{ opacity: 0, scale: 0.78 }}
                  transition={{
                    y: {
                      type: 'spring',
                      stiffness: 380,
                      damping: 32,
                      mass: 0.78,
                    },
                    opacity: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                    scale: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                  }}
                >
                  <span className="as-active-slab" />
                </motion.span>
              )}
            </AnimatePresence>

            {navItems.map((item, idx) => {
              const Icon = item.icon
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`as-nav-btn ${item.active ? 'is-active' : ''} ${
                    hoveredNavIndex === idx ? 'is-hovered' : ''
                  }`}
                  aria-current={item.active ? 'page' : undefined}
                  aria-label={item.label}
                  onMouseEnter={() => {
                    setHoveredNavIndex(idx)
                    preloadRoute(item.path)
                  }}
                  onFocus={() => preloadRoute(item.path)}
                  onPointerDown={() => preloadRoute(item.path)}
                  onClick={() => goTo(item.path)}
                >
                  <span className="as-nav-icon">
                    <Icon active={item.active} size={20} />
                  </span>
                </button>
              )
            })}
          </div>

          {/* 悬停 / 键盘聚焦时右侧零框建筑字排 */}
          <AnimatePresence>
            {bladeRevealed && (
              <motion.div
                key="blade-labels"
                className="as-blade-labels"
                aria-hidden="true"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                {navItems.map((item, idx) => {
                  const isFocusedRow = hoveredNavIndex === idx
                  return (
                    <motion.div
                      key={item.id}
                      className={`as-blade-label-row ${
                        item.active ? 'is-active' : ''
                      } ${isFocusedRow ? 'is-hovered' : ''}`}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{
                        opacity: 1,
                        x: isFocusedRow ? 2 : 0,
                      }}
                      exit={{ opacity: 0, x: -6 }}
                      transition={{
                        x: { type: 'spring', stiffness: 480, damping: 34 },
                        opacity: {
                          duration: 0.16,
                          delay: idx * 0.02,
                          ease: [0.22, 1, 0.36, 1],
                        },
                      }}
                    >
                      <span className="as-blade-label-dash" />
                      <span className="as-blade-label-text">{item.label}</span>
                    </motion.div>
                  )
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 底部浮岛：纯黑白账号印记（未登录点击直接平滑呈现登录页） */}
        <div
          className="as-bottom-island"
          aria-hidden={isAuthOverlay || undefined}
        >
          <button
            type="button"
            className={`as-user-btn ${isAuthed && userMenuOpen ? 'is-open' : ''} ${
              isAccountActive ? 'is-route-active' : ''
            }`}
            tabIndex={isAuthOverlay ? -1 : undefined}
            onClick={() => {
              if (!isAuthed) {
                goTo('/login')
                return
              }
              setUserMenuOpen((prev) => !prev)
            }}
            aria-expanded={isAuthed ? userMenuOpen : undefined}
            aria-haspopup={isAuthed ? 'menu' : undefined}
            aria-label={isAuthed ? '打开账号菜单' : '登录 flow'}
          >
            {monogram ? (
              <span className="as-user-monogram">{monogram}</span>
            ) : (
              <User size={16} strokeWidth={1.9} aria-hidden="true" />
            )}
            {isAuthed && passwordResetRequired && (
              <span className="as-alert-dot" aria-hidden="true" />
            )}
          </button>
          {(!isAuthed || !userMenuOpen) && (
            <span className="as-float-user-label" aria-hidden="true">
              {isAuthed ? displayName : '登录'}
            </span>
          )}
        </div>

        {/* ==================== 底部账号二级浮层（仅已登录态展开：设置与退出登录） ==================== */}
        <AnimatePresence>
          {isAuthed && userMenuOpen && (
            <motion.div
              key="user-secondary-menu"
              className="as-user-menu"
              role="menu"
              aria-label="账号菜单"
              initial={{ opacity: 0, x: -8, scale: 0.97 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -6, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="as-um-head">
                <div className="as-um-avatar">
                  {monogram || <User size={14} strokeWidth={1.9} />}
                </div>
                <div className="as-um-name">{displayName}</div>
              </div>

              <div className="as-um-sep" />

              <button
                type="button"
                role="menuitem"
                className={`as-um-item ${isSettingsActive ? 'is-active' : ''}`}
                onMouseEnter={() => preloadRoute('/settings')}
                onFocus={() => preloadRoute('/settings')}
                onClick={() => goTo('/settings')}
              >
                <Settings size={15} strokeWidth={1.85} aria-hidden="true" />
                <span>设置</span>
                {passwordResetRequired && (
                  <span className="as-um-dot" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                className="as-um-item is-danger"
                onClick={handleLogout}
              >
                <LogOut size={15} strokeWidth={1.85} aria-hidden="true" />
                <span>退出登录</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      {/* ==================== 移动端：顶部极简浮岛胶囊与下拉面板 ==================== */}
      <div className={`as-mobile-bar ${isCinema ? 'is-cinema' : 'is-standard'}`}>
        <button
          type="button"
          className="as-mob-pill-btn is-icon-only"
          aria-label="打开导航菜单"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen(true)}
        >
          <Menu size={17} strokeWidth={2} aria-hidden="true" />
        </button>

        {!isCinema && (
          <button
            type="button"
            className="as-mob-pill-btn"
            aria-label="打开账号菜单"
            onClick={() => setMobileMenuOpen(true)}
          >
            <User size={14} strokeWidth={1.9} aria-hidden="true" />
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
              className="as-mobile-sheet"
              role="dialog"
              aria-label="移动导航菜单"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="as-ms-head">
                <span className="as-ms-brand">
                  <FlowEmblem size={24} />
                  <span className="as-ms-wordmark">flow</span>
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
                      <Icon active={item.active} size={18} />
                      <span>{item.label}</span>
                    </button>
                  )
                })}
              </div>

              <div className="as-ms-sep" />

              <div className="as-ms-list">
                {isAuthed ? (
                  <>
                    <button
                      type="button"
                      className={`as-ms-link ${isSettingsActive ? 'is-active' : ''}`}
                      onMouseEnter={() => preloadRoute('/settings')}
                      onFocus={() => preloadRoute('/settings')}
                      onClick={() => goTo('/settings')}
                    >
                      <Settings size={17} strokeWidth={1.85} aria-hidden="true" />
                      <span>设置</span>
                    </button>

                    <button
                      type="button"
                      className="as-ms-link is-danger"
                      onClick={handleLogout}
                    >
                      <LogOut size={17} strokeWidth={1.85} aria-hidden="true" />
                      <span>退出登录</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="as-ms-link is-active"
                    onClick={() => goTo('/login')}
                  >
                    <LogIn size={16} strokeWidth={2} aria-hidden="true" />
                    <span>登录</span>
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
