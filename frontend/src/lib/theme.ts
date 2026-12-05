/* 主题模式（白天 / 夜间）工具 */

export type ThemeMode = 'dark' | 'light'

const STORAGE_KEY = 'aigc-theme'

/** 读取持久化的主题，默认夜间模式 */
export function getStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark'
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

/** 将主题应用到 <html data-theme> 与 color-scheme */
export function applyTheme(mode: ThemeMode) {
  const root = document.documentElement
  root.dataset.theme = mode
  root.style.colorScheme = mode
}

/** 持久化并应用主题 */
export function setTheme(mode: ThemeMode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    /* 忽略隐私模式等存储失败 */
  }
  applyTheme(mode)
}
