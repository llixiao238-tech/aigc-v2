/* ============================ 画布项目 Store（服务端布局同步层） ============================ */
/* 画布中心化重构 Phase 1：画布布局持久化到服务端（canvas_layout 表，key = 画布键）。
   - 挂载时 GET /api/workshop/canvas-layouts?projectId= 拉取项目画布列表
   - 编辑经 2s 防抖合并后 PUT /by-key/{canvasKey}（version 乐观锁，409 → conflictCanvasId）
   - 页面隐藏/关闭前 flush（keepalive）；组件卸载时冲刷（见 CanvasWorkspace 卸载副作用）
   - 原 IndexedDB 持久化已停用（旧数据静默废弃）；媒体经 /api/workshop/canvas/upload 换 fileRef
   store 仅承担服务端同步与项目 CRUD；节点/连线的工作态在 CanvasWorkspace 组件内管理 */

import { create } from 'zustand'

import type { CanvasProject } from './canvasTypes'

/** 服务端 canvas_layout 行 */
type CanvasLayoutRow = {
  id: number
  canvasKey: string
  projectId: number | null
  episodeId: number | null
  isMain: boolean
  title: string
  layoutJson: string
  version: number
  createdAt: string
  updatedAt: string | null
}

type LayoutPayload = Pick<CanvasProject, 'nodes' | 'connections' | 'backgroundMode' | 'viewport' | 'bizInit' | 'defaultGen' | 'connectionMode'>

type CanvasStoreState = {
  /** 服务端布局已加载（当前上下文） */
  hydrated: boolean
  /** 最近一次 loadContext 是否失败（失败时组件侧视为上下文未就绪，不读不写，防止空布局覆盖服务端） */
  hydrateFailed: boolean
  /** 已加载的项目上下文（切换项目时重新拉取） */
  hydratedProjectId: number | null
  projects: CanvasProject[]
  /** 发生并发冲突(409)的画布键，组件订阅后重拉服务端并提示 */
  conflictCanvasId: string | null
  /** 各画布的保存状态（顶栏状态点：saved / dirty / failed，N24） */
  saveStatus: Record<string, 'saved' | 'dirty' | 'failed'>
  /** 拉取项目的画布列表（projectId 缺省拉全量） */
  loadContext: (projectId?: number) => Promise<void>
  /** 创建画布项目（仅本地；首次编辑或显式 updateProject 后落服务端）。id 可选（绑定画布用固定 id 幂等创建） */
  createProject: (title?: string, id?: string) => string
  renameProject: (id: string, title: string) => void
  updateProject: (
    id: string,
    patch: Partial<Pick<CanvasProject, 'nodes' | 'connections' | 'backgroundMode' | 'viewport' | 'title' | 'bizInit' | 'defaultGen' | 'connectionMode'>>,
  ) => void
  /** 立即冲刷挂起的防抖保存（切换画布 / 页面隐藏 / 关闭时） */
  flushAll: () => void
  /** 手动重试保存（保存失败后用户点击状态点触发，N24） */
  retrySave: (id: string) => void
}

/** 服务端同步节流：高频拖拽/编辑合并为一次整体 PUT（SQLite 单写锁约束） */
const SYNC_DEBOUNCE_MS = 2000

/** 画布键 → 服务端版本号（0 = 尚未落库） */
const versions = new Map<string, number>()
/** 画布键 → 挂起的防抖定时器 */
const timers = new Map<string, ReturnType<typeof setTimeout>>()
/** 正在同步中的画布键 */
const inFlight = new Set<string>()

function canvasFetch(path: string, init: RequestInit = {}) {
  const token = localStorage.getItem('token')
  return fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...((init.headers as Record<string, string>) || {}),
    },
  })
}

function rowToProject(row: CanvasLayoutRow): CanvasProject {
  let layout: Partial<LayoutPayload> = {}
  try {
    layout = JSON.parse(row.layoutJson || '{}') as Partial<LayoutPayload>
  } catch {
    /* 损坏快照回落为空画布 */
  }
  return {
    id: row.canvasKey,
    title: row.title || '未命名画布',
    isMain: row.isMain,
    bizInit: Boolean(layout.bizInit),
    createdAt: row.createdAt || new Date().toISOString(),
    updatedAt: row.updatedAt || row.createdAt || new Date().toISOString(),
    nodes: Array.isArray(layout.nodes) ? layout.nodes : [],
    connections: Array.isArray(layout.connections) ? layout.connections : [],
    backgroundMode: layout.backgroundMode || 'dots',
    viewport: layout.viewport || { x: 0, y: 0, k: 1 },
    defaultGen: layout.defaultGen,
    connectionMode: layout.connectionMode,
  }
}

function scheduleSync(canvasKey: string) {
  const existing = timers.get(canvasKey)
  if (existing) clearTimeout(existing)
  timers.set(
    canvasKey,
    setTimeout(() => {
      timers.delete(canvasKey)
      void syncCanvas(canvasKey)
    }, SYNC_DEBOUNCE_MS),
  )
}

async function syncCanvas(canvasKey: string, keepalive = false) {
  const state = useCanvasStore.getState()
  const project = state.projects.find((p) => p.id === canvasKey)
  if (!project) return
  if (inFlight.has(canvasKey)) {
    scheduleSync(canvasKey)
    return
  }
  inFlight.add(canvasKey)
  useCanvasStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [canvasKey]: 'dirty' } }))
  try {
    const res = await canvasFetch(`/api/workshop/canvas-layouts/by-key/${encodeURIComponent(canvasKey)}`, {
      method: 'PUT',
      body: JSON.stringify({
        projectId: state.hydratedProjectId ?? undefined,
        title: project.title,
        layoutJson: JSON.stringify({
          nodes: project.nodes,
          connections: project.connections,
          backgroundMode: project.backgroundMode,
          viewport: project.viewport,
          defaultGen: project.defaultGen,
          connectionMode: project.connectionMode,
          /* bizInit 固化规则：曾落位过节点或显式标记过的画布永久 true（用户清空后不再自动初始化） */
          bizInit: Boolean(project.bizInit) || (project.nodes?.length ?? 0) > 0,
        }),
        version: versions.get(canvasKey) ?? 0,
      }),
      keepalive,
    })
    if (res.status === 409) {
      useCanvasStore.setState((s) => ({ conflictCanvasId: canvasKey, saveStatus: { ...s.saveStatus, [canvasKey]: 'failed' } }))
      return
    }
    if (!res.ok) {
      console.warn(`[canvasStore] 保存画布失败(${res.status}): ${canvasKey}`)
      useCanvasStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [canvasKey]: 'failed' } }))
      return
    }
    const data = (await res.json().catch(() => null)) as { version?: number } | null
    if (data && typeof data.version === 'number') versions.set(canvasKey, data.version)
    useCanvasStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [canvasKey]: 'saved' } }))
  } catch (err) {
    console.warn('[canvasStore] 保存画布请求异常:', err)
    useCanvasStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [canvasKey]: 'failed' } }))
  } finally {
    inFlight.delete(canvasKey)
  }
}

const initialViewport = { x: 0, y: 0, k: 1 }

export const useCanvasStore = create<CanvasStoreState>()((set, get) => ({
  hydrated: false,
  hydrateFailed: false,
  hydratedProjectId: null,
  projects: [],
  conflictCanvasId: null,
  saveStatus: {},

  loadContext: async (projectId) => {
    set({ hydrated: false })
    /* 失败重试（最多 3 次）：拉取失败绝不能让组件把本地空画布当真相写回服务端 */
    const maxAttempts = 3
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const query = projectId != null ? `?projectId=${projectId}` : ''
        const res = await canvasFetch(`/api/workshop/canvas-layouts${query}`)
        if (!res.ok) throw new Error(`加载画布失败(${res.status})`)
        const rows = (await res.json()) as CanvasLayoutRow[]
        rows.forEach((row) => versions.set(row.canvasKey, row.version))
        const synced = rows.map(rowToProject)
        /* 保留本地新建但尚未落库的画布（2s 防抖窗口内的新建） */
        const localOnly = get().projects.filter(
          (p) => !rows.some((row) => row.canvasKey === p.id) && (timers.has(p.id) || inFlight.has(p.id)),
        )
        set({ projects: [...synced, ...localOnly], hydrated: true, hydrateFailed: false, hydratedProjectId: projectId ?? null })
        return
      } catch (err) {
        console.warn(`[canvasStore] 拉取画布列表失败(第 ${attempt}/${maxAttempts} 次):`, err)
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 800 * attempt))
        }
      }
    }
    /* 全部重试失败：标记 hydrateFailed，组件侧保持「上下文未就绪」（不加载不写回） */
    set({ hydrated: true, hydrateFailed: true })
  },

  createProject: (title, id) => {
    const existing = get().projects.find((p) => p.id === id)
    if (existing && id) return existing.id
    const now = new Date().toISOString()
    const project: CanvasProject = {
      id: id || `canvas-${now}`,
      title: title || '未命名画布',
      createdAt: now,
      updatedAt: now,
      nodes: [],
      connections: [],
      backgroundMode: 'dots',
      viewport: initialViewport,
    }
    set((state) => ({ projects: [project, ...state.projects] }))
    return project.id
  },

  renameProject: (id, title) => {
    set((state) => ({
      projects: state.projects.map((project) =>
        project.id === id ? { ...project, title: title.trim() || project.title, updatedAt: new Date().toISOString() } : project,
      ),
    }))
    scheduleSync(id)
  },

  updateProject: (id, patch) => {
    set((state) => ({
      projects: state.projects.map((project) =>
        project.id === id ? { ...project, ...patch, updatedAt: new Date().toISOString() } : project,
      ),
      saveStatus: { ...state.saveStatus, [id]: 'dirty' },
    }))
    scheduleSync(id)
  },

  flushAll: () => {
    for (const key of Array.from(timers.keys())) {
      const timer = timers.get(key)
      if (timer) clearTimeout(timer)
      timers.delete(key)
      void syncCanvas(key, true)
    }
  },

  retrySave: (id) => {
    void syncCanvas(id)
  },
}))

/* 页面隐藏/关闭前冲刷挂起的保存（keepalive 保证请求在卸载后仍发出） */
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => useCanvasStore.getState().flushAll())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') useCanvasStore.getState().flushAll()
  })
}

/** 该画布是否已完成业务初始化（layoutJson.bizInit 固化标记）。
 *  false = 全新画布（服务端预建空行或本地新建），首次打开时执行业务初始化/惰性迁移；
 *  true = 曾落位过业务节点或被用户编辑/清空过，不再自动初始化 */
export function isBizInitialized(canvasKey: string): boolean {
  return Boolean(useCanvasStore.getState().projects.find((p) => p.id === canvasKey)?.bizInit)
}
