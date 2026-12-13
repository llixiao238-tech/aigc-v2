import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'
import { api } from '../api/client'
import { stepsFor, type OnboardingRole, type OnboardingStep, type StepStatus } from './steps'
import './onboarding.css'

interface StepState {
  key: string
  status: StepStatus
}

interface Progress {
  role: OnboardingRole
  total: number
  done: number
  steps: StepState[]
}

interface OnboardingContextValue {
  progress: Progress | null
  steps: OnboardingStep[]
  current: OnboardingStep | null
  statusOf: (key: string) => StepStatus
  collapsed: boolean
  setCollapsed: (value: boolean) => void
  openStep: (key: string) => void
  closeTour: () => void
  next: () => void
  skip: (key: string) => void
}

const OnboardingContext = createContext<OnboardingContextValue | null>(null)

const SNOOZE_KEY = 'aigc:onboarding:snooze'
const COLLAPSE_KEY = 'aigc:onboarding:collapsed'
const SKIP_SNOOZE_MS = 24 * 60 * 60 * 1000
const CLOSE_SNOOZE_MS = 12 * 60 * 60 * 1000

function readSnooze(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SNOOZE_KEY) || '{}')
  } catch {
    return {}
  }
}

function writeSnooze(map: Record<string, number>) {
  try {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify(map))
  } catch {
    /* 忽略隐私模式写入失败 */
  }
}

function snoozeUntil(key: string, duration: number) {
  const map = readSnooze()
  map[key] = Date.now() + duration
  writeSnooze(map)
}

function isSnoozed(key: string) {
  return (readSnooze()[key] || 0) > Date.now()
}

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const location = useLocation()
  const [progress, setProgress] = useState<Progress | null>(null)
  const [tourKey, setTourKey] = useState<string | null>(null)
  const [collapsed, setCollapsedState] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1')
  const autoStarted = useRef<Set<string>>(new Set())

  const refresh = useCallback(() => {
    if (location.pathname === '/home' || location.pathname === '/') return
    api<Progress>('/api/onboarding/progress')
      .then(setProgress)
      .catch(() => {
        /* 引导不是关键路径，失败静默 */
      })
  }, [location.pathname])

  // 页面切换后刷新完成状态（用户可能刚做完某一步）
  useEffect(() => {
    refresh()
  }, [refresh])

  const steps = useMemo(
    () => (progress && progress.total > 0 ? stepsFor(progress.role) : []),
    [progress],
  )

  const statusOf = useCallback(
    (key: string): StepStatus => progress?.steps.find((s) => s.key === key)?.status ?? 'PENDING',
    [progress],
  )

  // 顺序推进：进入某页时，若「当前待办步骤」正好属于该页，自动开始引导
  useEffect(() => {
    if (!progress || tourKey) return
    const pending = steps.filter((s) => statusOf(s.key) === 'PENDING')
    const step = pending.find((s) => s.route.test(location.pathname))
    if (!step) return
    // 前序步骤未完成时不越级
    const index = steps.findIndex((s) => s.key === step.key)
    if (steps.slice(0, index).some((s) => statusOf(s.key) === 'PENDING')) return
    if (autoStarted.current.has(step.key) || isSnoozed(step.key)) return
    autoStarted.current.add(step.key)
    const timer = window.setTimeout(() => setTourKey(step.key), 900)
    return () => window.clearTimeout(timer)
  }, [progress, location.pathname, steps, statusOf, tourKey])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTourKey(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const setCollapsed = useCallback((value: boolean) => {
    setCollapsedState(value)
    try {
      localStorage.setItem(COLLAPSE_KEY, value ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [])

  const current = useMemo(
    () => steps.find((s) => s.key === tourKey) ?? null,
    [steps, tourKey],
  )

  const openStep = useCallback((key: string) => setTourKey(key), [])

  const closeTour = useCallback(() => {
    if (tourKey) snoozeUntil(tourKey, CLOSE_SNOOZE_MS)
    setTourKey(null)
  }, [tourKey])

  const next = useCallback(() => {
    setTourKey(null)
    refresh()
  }, [refresh])

  const skip = useCallback(
    (key: string) => {
      snoozeUntil(key, SKIP_SNOOZE_MS)
      setProgress((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          steps: prev.steps.map((s) => (s.key === key ? { ...s, status: 'SKIPPED' } : s)),
        }
      })
      setTourKey(null)
      api(`/api/onboarding/progress/${key}/skip`, { method: 'POST' }).catch(() => {
        /* 跳过失败不影响继续使用 */
      })
    },
    [],
  )

  const value: OnboardingContextValue = {
    progress,
    steps,
    current,
    statusOf,
    collapsed,
    setCollapsed,
    openStep,
    closeTour,
    next,
    skip,
  }

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>
}

export function useOnboarding() {
  const ctx = useContext(OnboardingContext)
  if (!ctx) throw new Error('useOnboarding 必须在 OnboardingProvider 内使用')
  return ctx
}
