// Shared lazy route loaders, hover/idle preloading, and layout predicates

export const loadHomePage = () => import('./pages/home/HomePage')
export const loadWorkshopPage = () => import('./pages/workshop/WorkshopPage')
export const loadFlowCanvasPage = () => import('./pages/flow-canvas/FlowCanvasPage')
export const loadProjectWorkspacePage = () => import('./pages/workspace/ProjectWorkspacePage')
export const loadDirectorConsole = () => import('./pages/workshop/DirectorConsole')
export const loadLibraryPage = () => import('./pages/library/LibraryPage')
export const loadAccountPage = () => import('./pages/AccountPage')
export const loadMyCoursesPanel = () => import('./pages/account/MyCoursesPanel')
export const loadAdminPage = () => import('./pages/AdminPage')
export const loadCraftShowcasePage = () => import('./pages/craft-showcase/CraftShowcasePage')

const preloaded = new Set<string>()

function safePreload(key: string, loader: () => Promise<unknown>): void {
  if (preloaded.has(key)) return
  preloaded.add(key)
  loader().catch(() => {
    // Allow retry if a transient network error occurred
    preloaded.delete(key)
  })
}

export function preloadRoute(path: string): void {
  const cleanPath = path.split('?')[0].split('#')[0]
  if (cleanPath === '/' || cleanPath === '/home') {
    safePreload('/home', loadHomePage)
  } else if (cleanPath.startsWith('/workshop')) {
    safePreload('/workshop', loadWorkshopPage)
  } else if (cleanPath.startsWith('/library') || cleanPath.startsWith('/skills')) {
    safePreload('/library', loadLibraryPage)
  } else if (cleanPath.startsWith('/settings') || cleanPath === '/account') {
    safePreload('/settings', loadAccountPage)
  }
}

export function preloadPrimaryNavRoutes(): void {
  safePreload('/home', loadHomePage)
  safePreload('/workshop', loadWorkshopPage)
  safePreload('/library', loadLibraryPage)
  safePreload('/settings', loadAccountPage)
}

/** 项目详情工作台与分镜导演台保持全屏沉浸画布（仅已登录态隐藏主侧边栏） */
export function shouldHideNav(pathname: string, isAuthed: boolean): boolean {
  return (
    isAuthed &&
    (/^\/workshop\/[^/]+/.test(pathname) ||
      pathname.includes('/episode/') ||
      pathname.includes('/episodes/') ||
      pathname.includes('/workspace'))
  )
}

/** 纯黑影院暗房路由（未登录态全站、/home、/workshop、新版 Flow 画布 /workshop/:id、/library、/skills、/login、/register） */
export function isCinemaRoute(pathname: string, isAuthed: boolean): boolean {
  return (
    !isAuthed ||
    pathname === '/home' ||
    pathname === '/' ||
    pathname === '/workshop' ||
    pathname === '/workshop/' ||
    (/^\/workshop\/[^/]+$/.test(pathname)) ||
    pathname.startsWith('/library') ||
    pathname.startsWith('/skills') ||
    pathname === '/login' ||
    pathname === '/register'
  )
}

/** 未登录态叠浮在登录页背景上方的导航模式 */
export function isAuthOverlayRoute(pathname: string, isAuthed: boolean): boolean {
  return (
    !isAuthed &&
    (pathname.startsWith('/workshop') ||
      pathname.startsWith('/library') ||
      pathname.startsWith('/skills') ||
      pathname.startsWith('/settings') ||
      pathname === '/account' ||
      pathname === '/login' ||
      pathname === '/register')
  )
}
