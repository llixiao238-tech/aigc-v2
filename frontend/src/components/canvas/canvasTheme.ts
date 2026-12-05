/* ============================ 画布主题 ============================ */
/* 与全局 data-theme 联动：日间模式使用浅色画布，夜间模式使用深色画布 */

export interface CanvasPalette {
  canvas: {
    background: string
    dot: string
    line: string
    selectionStroke: string
    selectionFill: string
  }
  node: {
    fill: string
    panel: string
    stroke: string
    activeStroke: string
    placeholder: string
    text: string
    muted: string
    faint: string
  }
  toolbar: {
    panel: string
    border: string
    item: string
    itemHover: string
    activeBg: string
    activeText: string
  }
}

const DARK: CanvasPalette = {
  canvas: {
    background: '#101013',
    dot: 'rgba(255,255,255,0.22)',
    line: 'rgba(255,255,255,0.08)',
    selectionStroke: '#8b5cf6',
    selectionFill: 'rgba(139,92,246,0.10)',
  },
  node: {
    fill: '#1a1a1f',
    panel: '#1f1f26',
    stroke: 'rgba(255,255,255,0.14)',
    activeStroke: '#8b5cf6',
    placeholder: '#6b6b75',
    text: '#f2f2f4',
    muted: '#a8a8b3',
    faint: '#6b6b75',
  },
  toolbar: {
    panel: 'rgba(26,26,31,0.94)',
    border: 'rgba(255,255,255,0.12)',
    item: '#a8a8b3',
    itemHover: 'rgba(255,255,255,0.08)',
    activeBg: 'rgba(139,92,246,0.16)',
    activeText: '#c4b5fd',
  },
}

const LIGHT: CanvasPalette = {
  canvas: {
    background: '#f5f5f7',
    dot: 'rgba(0,0,0,0.18)',
    line: 'rgba(0,0,0,0.06)',
    selectionStroke: '#8b5cf6',
    selectionFill: 'rgba(139,92,246,0.10)',
  },
  node: {
    fill: '#ffffff',
    panel: '#ffffff',
    stroke: 'rgba(0,0,0,0.12)',
    activeStroke: '#8b5cf6',
    placeholder: '#a1a1a6',
    text: '#1d1d1f',
    muted: '#6e6e73',
    faint: '#a1a1a6',
  },
  toolbar: {
    panel: 'rgba(255,255,255,0.94)',
    border: 'rgba(0,0,0,0.10)',
    item: '#6e6e73',
    itemHover: 'rgba(0,0,0,0.05)',
    activeBg: 'rgba(139,92,246,0.12)',
    activeText: '#7c3aed',
  },
}

function isLightTheme(): boolean {
  if (typeof document === 'undefined') return false
  return document.documentElement.getAttribute('data-theme') === 'light'
}

/** 读取时实时解析当前主题，主题切换后重新渲染即可生效 */
export const CANVAS_THEME: CanvasPalette = new Proxy(DARK, {
  get(_target, key: keyof CanvasPalette) {
    return (isLightTheme() ? LIGHT : DARK)[key]
  },
})

/** 小地图中各节点类型的色块颜色 */
export const NODE_MINIMAP_COLORS: Record<string, string> = {
  image: '#8b5cf6',
  text: '#f59e0b',
  video: '#3b82f6',
  audio: '#10b981',
}
