/* 主题工具：全平台锁定纯黑白暗房模式 */

export type ThemeMode = 'dark' | 'light'

const STORAGE_KEY = 'aigc-theme'

/** 读取主题，全平台统一返回暗房模式 */
export function getStoredTheme(): ThemeMode {
  return 'dark'
}

/** 将暗房主题应用到 <html data-theme> 与 color-scheme */
export function applyTheme(_mode?: ThemeMode) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = 'dark'
  root.style.colorScheme = 'dark'
}

/** 持久化并应用暗房主题 */
export function setTheme(_mode?: ThemeMode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, 'dark')
  } catch {
    /* 忽略隐私模式等存储失败 */
  }
  applyTheme('dark')
}
