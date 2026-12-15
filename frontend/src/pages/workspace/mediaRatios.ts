/**
 * 图像 / 视频生成的比例与节点尺寸换算。
 * 单独成文件，供画布、节点正文与工作流 store 共用（避免 store 反过来依赖组件）。
 */

/** 宽高比选项：形状按真实比例绘制，Auto 交给模型跟随首帧或参考图 */
export const MEDIA_RATIOS: Array<{ value: string; label: string; w: number; h: number }> = [
  { value: 'auto', label: 'Auto', w: 16, h: 9 },
  { value: '16:9', label: '16:9', w: 16, h: 9 },
  { value: '4:3', label: '4:3', w: 4, h: 3 },
  { value: '1:1', label: '1:1', w: 1, h: 1 },
  { value: '3:4', label: '3:4', w: 3, h: 4 },
  { value: '9:16', label: '9:16', w: 9, h: 16 },
  { value: '21:9', label: '21:9', w: 21, h: 9 },
]

export const mediaRatio = (value?: string) =>
  MEDIA_RATIOS.find((r) => r.value === (value || '16:9')) || MEDIA_RATIOS[1]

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
 * 节点宽度随比例走：保持图像区面积基本不变（16:9 时取设计宽度 420），
 * 竖屏变窄变高、宽银幕变宽变矮；再夹到节点最小/最大宽度之间。
 */
export const mediaNodeWidth = (value?: string) =>
  Math.round(Math.min(560, Math.max(360, Math.sqrt(99225 * mediaAspect(value)))))

/** 图像 / 视频生成节点：只有这两类工具按比例决定节点尺寸 */
export const isMediaGenTool = (toolId?: string | null) =>
  toolId === 'image.generate' || toolId === 'video.generate'

/** 一级界面上的摘要按钮文案：只带基本参数 */
export function mediaSettingsSummary(
  kind: 'image' | 'video',
  params: { ratio?: string; resolution?: string; durationSec?: number },
) {
  if (kind === 'video') {
    const res = (params.resolution || '768P').toLowerCase()
    return `${mediaRatio(params.ratio).label} · ${params.durationSec || 5}s · ${res}`
  }
  return `${mediaRatio(params.ratio).label} · ${(params.resolution || '2K').toLowerCase()}`
}
