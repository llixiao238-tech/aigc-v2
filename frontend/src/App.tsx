import { lazy, Suspense, useEffect, useRef } from 'react'
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useAuth } from './stores/auth'
import { trackPageVisit } from './lib/visitorTracker'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import { ToastProvider } from './components/Toast'
import { prefersReducedMotion } from './components/motion/config'
import {
  isAuthOverlayRoute,
  isCinemaRoute,
  loadAccountPage,
  loadAdminPage,
  loadCraftShowcasePage,
  loadDirectorConsole,
  loadFlowCanvasPage,
  loadHomePage,
  loadLibraryPage,
  loadMyCoursesPanel,
  loadWorkshopPage,
  preloadPrimaryNavRoutes,
  shouldHideNav,
} from './routeLoaders'

const HomePage = lazy(loadHomePage)
const WorkshopPage = lazy(loadWorkshopPage)
const FlowCanvasPage = lazy(loadFlowCanvasPage)
const DirectorConsole = lazy(loadDirectorConsole)
const LibraryPage = lazy(loadLibraryPage)
const AccountPage = lazy(loadAccountPage)
const MyCoursesPanel = lazy(loadMyCoursesPanel)
const AdminPage = lazy(loadAdminPage)
const CraftShowcasePage = lazy(loadCraftShowcasePage)
const StyleAuditPage = lazy(() => import('./pages/home/StyleAuditPage'))
const DirectorSpacePage = lazy(() => import('./pages/home/DirectorSpacePage'))
const FlowDebugPage = lazy(() => import('./pages/flow-canvas/FlowDebugPage'))

function PageLoading() {
  return (
    <div className="app-page-loading" role="status" aria-label="页面加载中">
      <span className="app-page-loading-dot" aria-hidden="true" />
    </div>
  )
}

/** 教学工作台路由守卫：仅教师/平台管理员可进入 */
function RequireStaff({ children }: { children: React.ReactNode }) {
  const { role } = useAuth()
  if (role !== 'ADMIN' && role !== 'TEACHER') {
    return <Navigate to="/workshop" replace />
  }
  return <>{children}</>
}

/** 平台控制台路由守卫：仅平台管理员可进入 */
function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { role } = useAuth()
  if (role !== 'ADMIN') {
    return <Navigate to="/workshop" replace />
  }
  return <>{children}</>
}

/** 旧 /admin 入口：按角色重定向到对应平面 */
function LegacyAdminRedirect() {
  const { role } = useAuth()
  if (role === 'ADMIN') return <Navigate to="/console" replace />
  if (role === 'TEACHER') return <Navigate to="/teach" replace />
  return <Navigate to="/workshop" replace />
}

/** 兼容旧路由 /workshop/:pid/workspace 与 /workshop/:pid/episodes/:eid → 统一项目工作台 */
function LegacyWorkspaceRedirect() {
  const { projectId } = useParams<{ projectId: string }>()
  return <Navigate to={`/workshop/${projectId}`} replace />
}

/** 兼容旧单数剧集导演台链接 /workshop/:pid/episode/:eid/director → /episodes/:eid/director */
function LegacyDirectorRedirect() {
  const { projectId, eid } = useParams<{ projectId: string; eid: string }>()
  const location = useLocation()
  return <Navigate to={`/workshop/${projectId}/episodes/${eid}/director${location.search}`} replace />
}

/** 学生个人域：我的课程（与设置平级，不再嵌套在设置里） */
function CoursesPage() {
  return (
    <div style={{ height: '100%', overflow: 'auto', padding: 24 }}>
      <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.03em' }}>我的课程</h1>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 6 }}>课程进度与课时积分发放</div>
      <div style={{ height: 1, background: 'var(--border-subtle)', margin: '20px 0' }} />
      <MyCoursesPanel />
    </div>
  )
}

function getRouteRank(pathname: string): number {
  if (pathname === '/' || pathname === '/home') return 0
  if (pathname.startsWith('/workshop')) return 1
  if (pathname.startsWith('/library') || pathname.startsWith('/skills')) return 2
  return 3
}

const STAGE_EASE = [0.22, 1, 0.36, 1] as const
const STAGE_EXIT_EASE = [0.4, 0, 1, 1] as const

const stageVariants = {
  initial: (dir: number) =>
    prefersReducedMotion()
      ? { opacity: 0 }
      : { opacity: 0, y: dir === 0 ? 8 : dir * 16, scale: 0.994 },
  animate: prefersReducedMotion()
    ? { opacity: 1, transition: { duration: 0.08 } }
    : {
        opacity: 1,
        y: 0,
        scale: 1,
        transition: {
          opacity: { duration: 0.24, ease: STAGE_EASE },
          y: { duration: 0.3, ease: STAGE_EASE },
          scale: { duration: 0.3, ease: STAGE_EASE },
        },
      },
  exit: (dir: number) =>
    prefersReducedMotion()
      ? { opacity: 0, transition: { duration: 0.06 } }
      : {
          opacity: 0,
          y: dir === 0 ? -6 : dir * -12,
          scale: 0.992,
          transition: {
            opacity: { duration: 0.18, ease: STAGE_EXIT_EASE },
            y: { duration: 0.22, ease: STAGE_EASE },
            scale: { duration: 0.22, ease: STAGE_EASE },
          },
        },
}

interface RouteStageProps {
  direction: number
  hasRailGutter: boolean
  isCinemaStage: boolean
  isFullViewportStage: boolean
  children: React.ReactNode
}

function RouteStage({
  direction,
  hasRailGutter,
  isCinemaStage,
  isFullViewportStage,
  children,
}: RouteStageProps) {
  const isPresent = useIsPresent()
  return (
    <motion.div
      custom={direction}
      variants={stageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={`app-route-stage ${isCinemaStage ? 'is-cinema-stage' : ''} ${
        hasRailGutter ? 'has-rail-gutter' : ''
      }`}
      style={{
        overflow: isFullViewportStage ? 'hidden' : 'auto',
        zIndex: isPresent ? 2 : 1,
        pointerEvents: isPresent ? 'auto' : 'none',
      }}
    >
      {children}
    </motion.div>
  )
}

function AnimatedRoutes({ isAuthed }: { isAuthed: boolean }) {
  const location = useLocation()
  const pathname = location.pathname

  const isAuthGatedView = isAuthOverlayRoute(pathname, isAuthed)

  // 同一逻辑域内切换不触发整页闪烁；未登录态在画布/个性化/头像间切换复用同一登录舞台
  const motionKey = isAuthGatedView
    ? 'auth-gate'
    : pathname === '/' || pathname === '/home'
      ? '/home'
      : pathname.startsWith('/settings')
        ? '/settings'
        : pathname.startsWith('/library') || pathname.startsWith('/skills')
          ? '/library'
          : pathname

  const routeRank = getRouteRank(pathname)
  const navTrackRef = useRef<{ key: string; rank: number; dir: number }>({
    key: motionKey,
    rank: routeRank,
    dir: 0,
  })
  if (navTrackRef.current.key !== motionKey) {
    const prevRank = navTrackRef.current.rank
    const dir = routeRank === prevRank ? 0 : routeRank > prevRank ? 1 : -1
    navTrackRef.current = { key: motionKey, rank: routeRank, dir }
  }
  const direction = navTrackRef.current.dir

  const isFullViewportStage =
    isAuthGatedView ||
    pathname === '/' ||
    pathname === '/home' ||
    pathname === '/workshop' ||
    pathname === '/workshop/' ||
    /^\/workshop\/[^/]+$/.test(pathname) ||
    pathname.startsWith('/library') ||
    pathname.startsWith('/skills')

  const hasRailGutter = !shouldHideNav(pathname, isAuthed) && !isAuthGatedView
  const isCinemaStage = isCinemaRoute(pathname, isAuthed)

  return (
    <div className="app-stage-host">
      <AnimatePresence initial={false} custom={direction}>
        <RouteStage
          key={motionKey}
          direction={direction}
          hasRailGutter={hasRailGutter}
          isCinemaStage={isCinemaStage}
          isFullViewportStage={isFullViewportStage}
        >
          <Suspense fallback={<PageLoading />}>
            {isAuthed ? (
              <Routes location={location}>
                <Route path="/" element={<Navigate to="/home" replace />} />
                <Route path="/home" element={<HomePage />} />
                <Route path="/workshop" element={<WorkshopPage />} />
                <Route path="/workshop/:projectId" element={<FlowCanvasPage />} />
                <Route path="/workshop/:projectId/legacy" element={<LegacyWorkspaceRedirect />} />
                <Route path="/workshop/:projectId/workspace" element={<LegacyWorkspaceRedirect />} />
                <Route path="/workshop/:projectId/episodes/:eid/director" element={<DirectorConsole />} />
                <Route path="/workshop/:projectId/episode/:eid/director" element={<LegacyDirectorRedirect />} />
                <Route path="/workshop/:projectId/episodes/:eid" element={<LegacyWorkspaceRedirect />} />
                <Route path="/workshop/:projectId/episode/:eid" element={<LegacyWorkspaceRedirect />} />
                <Route path="/library" element={<LibraryPage />} />
                <Route path="/skills" element={<LibraryPage initialTab="skills" />} />
                <Route path="/courses" element={<CoursesPage />} />
                <Route path="/settings/courses" element={<Navigate to="/courses" replace />} />
                <Route path="/settings/*" element={<AccountPage />} />
                <Route path="/account" element={<Navigate to="/settings" replace />} />
                <Route path="/teach" element={<RequireStaff><AdminPage plane="teach" /></RequireStaff>} />
                <Route path="/console" element={<RequireAdmin><AdminPage plane="console" /></RequireAdmin>} />
                <Route path="/admin" element={<LegacyAdminRedirect />} />
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Routes>
            ) : (
              <Routes location={location}>
                <Route path="/" element={<Navigate to="/home" replace />} />
                <Route path="/home" element={<HomePage />} />
                <Route path="/workshop" element={<LoginPage redirectTo="/workshop" />} />
                <Route path="/workshop/*" element={<LoginPage redirectTo={pathname} />} />
                <Route path="/library" element={<LoginPage redirectTo="/library" />} />
                <Route path="/skills" element={<LoginPage redirectTo="/skills" />} />
                <Route path="/settings/*" element={<LoginPage redirectTo="/settings" />} />
                <Route path="/account" element={<LoginPage redirectTo="/settings" />} />
                <Route path="/login" element={<LoginPage initialMode="login" />} />
                <Route path="/register" element={<LoginPage initialMode="register" />} />
                <Route path="*" element={<Navigate to="/home" replace />} />
              </Routes>
            )}
          </Suspense>
        </RouteStage>
      </AnimatePresence>
    </div>
  )
}

export default function App() {
  const { isAuthed } = useAuth()
  const location = useLocation()

  // 记录全站访客页面访问（落地页共享同一 visitorId）
  useEffect(() => {
    const timer = window.setTimeout(() => {
      trackPageVisit(location.pathname)
    }, 120)
    return () => window.clearTimeout(timer)
  }, [location.pathname])

  // 仅在已登录态下空闲预加载主导航路由分包，避免访客在 /home 首页时额外抢占视频带宽
  useEffect(() => {
    if (!isAuthed) return
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (handle: number) => void
    }
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(() => preloadPrimaryNavRoutes(), { timeout: 2500 })
      return () => {
        if (typeof win.cancelIdleCallback === 'function') win.cancelIdleCallback(id)
      }
    }
    const timer = window.setTimeout(() => preloadPrimaryNavRoutes(), 1800)
    return () => window.clearTimeout(timer)
  }, [isAuthed])

  // 独立全幅标杆路由（零入侵业务鉴权，随时直接打开验收）
  if (location.pathname === '/craft-showcase') {
    return (
      <Suspense fallback={<PageLoading />}>
        <CraftShowcasePage />
      </Suspense>
    )
  }

  if (location.pathname === '/style-audit') {
    return (
      <Suspense fallback={<PageLoading />}>
        <StyleAuditPage />
      </Suspense>
    )
  }

  if (location.pathname === '/director-space') {
    return (
      <Suspense fallback={<PageLoading />}>
        <DirectorSpacePage />
      </Suspense>
    )
  }

  if (location.pathname === '/flow-debug') {
    return (
      <Suspense fallback={<PageLoading />}>
        <FlowDebugPage />
      </Suspense>
    )
  }

  return (
    <ToastProvider>
      <Layout>
        <AnimatedRoutes isAuthed={isAuthed} />
      </Layout>
    </ToastProvider>
  )
}
