import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useAuth } from './stores/auth'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import { ToastProvider } from './components/Toast'
import { OnboardingProvider } from './onboarding/OnboardingProvider'
import TaskWidget from './onboarding/TaskWidget'
import TourOverlay from './onboarding/TourOverlay'
const HomePage = lazy(() => import('./pages/home/HomePage'))
const WorkshopPage = lazy(() => import('./pages/workshop/WorkshopPage'))
const ProjectWorkspacePage = lazy(() => import('./pages/workspace/ProjectWorkspacePage'))
const DirectorConsole = lazy(() => import('./pages/workshop/DirectorConsole'))
const LibraryPage = lazy(() => import('./pages/LibraryPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const MyCoursesPanel = lazy(() => import('./pages/account/MyCoursesPanel'))
const AdminPage = lazy(() => import('./pages/AdminPage'))
const CraftShowcasePage = lazy(() => import('./pages/craft-showcase/CraftShowcasePage'))

function PageLoading() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh', color: 'var(--text-secondary)', fontSize: 14 }}>
      加载中...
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

function AnimatedRoutes({ isAuthed }: { isAuthed: boolean }) {
  const location = useLocation()
  const pathname = location.pathname

  const isAuthGatedView =
    !isAuthed &&
    (pathname.startsWith('/workshop') ||
      pathname.startsWith('/library') ||
      pathname.startsWith('/skills') ||
      pathname.startsWith('/settings') ||
      pathname === '/account' ||
      pathname === '/login' ||
      pathname === '/register')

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

  const isFullViewportStage =
    isAuthGatedView ||
    pathname === '/' ||
    pathname === '/home' ||
    pathname === '/workshop' ||
    pathname === '/workshop/'

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={motionKey}
        initial={{ opacity: 0, y: 6, scale: 0.992 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -4, scale: 0.996 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        style={{
          height: '100%',
          overflow: isFullViewportStage ? 'hidden' : 'auto',
        }}
      >
        <Suspense fallback={<PageLoading />}>
          {isAuthed ? (
            <Routes location={location}>
              <Route path="/" element={<Navigate to="/home" replace />} />
              <Route path="/home" element={<HomePage />} />
              <Route path="/workshop" element={<WorkshopPage />} />
              <Route path="/workshop/:projectId" element={<ProjectWorkspacePage />} />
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
      </motion.div>
    </AnimatePresence>
  )
}

export default function App() {
  const { isAuthed } = useAuth()
  const location = useLocation()

  // 独立全幅标杆路由（零入侵业务鉴权，随时直接打开 /craft-showcase 验收）
  if (location.pathname === '/craft-showcase') {
    return (
      <Suspense fallback={<PageLoading />}>
        <CraftShowcasePage />
      </Suspense>
    )
  }

  const isHome = location.pathname === '/home' || location.pathname === '/'

  return (
    <ToastProvider>
      <Layout>
        <AnimatedRoutes isAuthed={isAuthed} />
        {isAuthed && !isHome && (
          <OnboardingProvider>
            <TaskWidget />
            <TourOverlay />
          </OnboardingProvider>
        )}
      </Layout>
    </ToastProvider>
  )
}
