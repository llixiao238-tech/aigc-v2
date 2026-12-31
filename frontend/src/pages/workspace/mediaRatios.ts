/**
 * 图像 / 视频生成的比例与节点尺寸换算。
 * 单独成文件，供画布、节点正文与工作流 store 共用（避免 store 反过来依赖组件）。
 */

/** 宽高比选项：形状按真实比例绘制，Auto 交给模型跟随首帧或参考图 */
export const MEDIA_RATIOS: Array<{ value: string; label: string; w: number; h: number }> = [
  { value: 'auto', label: 'Auto', w: 16, h: 9 },
  { value: '16:9', label: '16:9', w: 16, h: 9 },
  { value: '4:3', label: '4:3', w: 4, h: 3 },
  { value: '3:2', label: '3:2', w: 3, h: 2 },
  { value: '4:5', label: '4:5', w: 4, h: 5 },
  { value: '1:1', label: '1:1', w: 1, h: 1 },
  { value: '2:3', label: '2:3', w: 2, h: 3 },
  { value: '3:4', label: '3:4', w: 3, h: 4 },
  { value: '9:16', label: '9:16', w: 9, h: 16 },
  { value: '21:9', label: '21:9', w: 21, h: 9 },
]

export const mediaRatio = (value?: string) => {
  const key = value || '16:9'
  const found = MEDIA_RATIOS.find((r) => r.value === key)
  if (found) return found
  if (key.includes(':')) {
    const [rw, rh] = key.split(':').map(Number)
    if (Number.isFinite(rw) && Number.isFinite(rh) && rw > 0 && rh > 0) {
      return { value: key, label: key, w: rw, h: rh }
    }
  }
  return MEDIA_RATIOS[1]
}

/** 图像区的 CSS 宽高比（Auto 预览按 16:9） */
export const mediaAspectCss = (value?: string) => {
  const r = mediaRatio(value)
  return `${r.w} / ${r.h}`
}

/** 图像区宽高比数值（Auto 按 16:9） */
export const mediaAspect = (value?: string) => {
  const r = mediaRatio(value)
  return r.w / r.h
}

/**
 * 节点宽度随比例走：保持图像区面积基本不变（16:9 时取设计宽度 630），
 * 竖屏变窄变高、宽银幕变宽变矮；再夹到节点最小/最大宽度之间。
 */
export const mediaNodeWidth = (value?: string) =>
  Math.round(Math.min(840, Math.max(540, Math.sqrt(223256.25 * mediaAspect(value)))))

/** 图像 / 视频生成节点：只有这两类工具按比例决定节点尺寸 */
export const isMediaGenTool = (toolId?: string | null) =>
  toolId === 'image.generate' || toolId === 'video.generate'

/** 竖屏比例（9:16 / 3:4）的图像或视频生成节点：提示词区改放至主卡片右侧、与底边齐平 */
export const isPortraitSideParams = (toolId?: string | null, ratio?: string) =>
  isMediaGenTool(toolId) && (ratio === '9:16' || ratio === '3:4')

/** 竖屏节点右侧提示词区的间距与宽度（与 workspace-v4.css 的 .wf-node.is-side-params > .krea-params 保持一致） */
export const SIDE_PARAMS_GAP = 10
export const SIDE_PARAMS_WIDTH = 360

/** 处理节点双击展开后：左侧工具选择细栏与右侧动态编辑栏的尺寸常量（与 workspace-v4.css 一致） */
export const PROC_RAIL_WIDTH = 46
export const PROC_RAIL_GAP = 20
export const PROC_PANEL_WIDTH = 260
export const PROC_PANEL_GAP = 12

export const VIDEO_MODE_LABEL: Record<string, string> = {
  reference: '参考',
  'first-frame': '首帧',
  'first-last-frame': '首尾帧',
}

/** 一级界面上的摘要按钮文案：只带当前模型真实生效的参数 */
export function mediaSettingsSummary(
  kind: 'image' | 'video',
  params: {
    ratio?: string
    resolution?: string
    durationSec?: number
    mode?: string
    showMode?: boolean
    hideRatio?: boolean
  },
) {
  if (kind === 'video') {
    const parts: string[] = []
    if (params.showMode && params.mode && VIDEO_MODE_LABEL[params.mode]) {
      parts.push(VIDEO_MODE_LABEL[params.mode])
    }
    if (!params.hideRatio) {
      parts.push(mediaRatio(params.ratio).label)
    }
    parts.push(params.durationSec === -1 ? '自动' : `${params.durationSec || 5}s`)
    parts.push((params.resolution || '768P').toLowerCase())
    return parts.join(' · ')
  }
  return `${mediaRatio(params.ratio).label} · ${(params.resolution || '2K').toLowerCase()}`
}
