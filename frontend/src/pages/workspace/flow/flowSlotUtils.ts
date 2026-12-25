import { getToolInputParams } from '../toolInputs'
import type { WorkflowNode, WorkflowPromptRef } from '../types'

/**
 * 槽位名归一化：严格对齐 toolInputs.ts 的真实 camelCase 键名，
 * 兼容中文口语（首帧/尾帧/参考图/底图/调色参考/源视频/驱动音轨/角色）与 snake_case 别名。
 */
const SLOT_ALIAS: Record<string, string> = {
  // camelCase exact
  startframe: 'startFrame',
  endframe: 'endFrame',
  refimage: 'refImage',
  refvideo: 'refVideo',
  refaudio: 'refAudio',
  baseimage: 'baseImage',
  refstyle: 'refStyle',
  srcvideo: 'srcVideo',
  driveaudio: 'driveAudio',
  refchar: 'refChar',
  // snake_case & plural
  first_frame: 'startFrame',
  start_frame: 'startFrame',
  last_frame: 'endFrame',
  end_frame: 'endFrame',
  ref_image: 'refImage',
  ref_images: 'refImage',
  reference_image: 'refImage',
  ref_video: 'refVideo',
  ref_videos: 'refVideo',
  ref_audio: 'refAudio',
  ref_audios: 'refAudio',
  base_image: 'baseImage',
  ref_style: 'refStyle',
  style_ref: 'refStyle',
  src_video: 'srcVideo',
  source_video: 'srcVideo',
  drive_audio: 'driveAudio',
  ref_char: 'refChar',
  // Chinese labels
  首帧: 'startFrame',
  首帧图: 'startFrame',
  第一帧: 'startFrame',
  开头帧: 'startFrame',
  开始帧: 'startFrame',
  起始帧: 'startFrame',
  开头: 'startFrame',
  首帧位置: 'startFrame',
  尾帧: 'endFrame',
  尾帧图: 'endFrame',
  最后帧: 'endFrame',
  最后一帧: 'endFrame',
  结束帧: 'endFrame',
  结尾帧: 'endFrame',
  末尾帧: 'endFrame',
  结束: 'endFrame',
  参考图: 'refImage',
  参考图片: 'refImage',
  图片参考: 'refImage',
  图参考: 'refImage',
  主体参考: 'refImage',
  主体图: 'refImage',
  参考主体: 'refImage',
  参考: 'refImage',
  参考视频: 'refVideo',
  视频参考: 'refVideo',
  参考动效: 'refVideo',
  参考片: 'refVideo',
  参考音频: 'refAudio',
  音频参考: 'refAudio',
  声音参考: 'refAudio',
  音色参考: 'refAudio',
  音色: 'refAudio',
  参考音: 'refAudio',
  参考声音: 'refAudio',
  底图: 'baseImage',
  原图: 'baseImage',
  主图: 'baseImage',
  编辑底图: 'baseImage',
  基础图: 'baseImage',
  源图: 'baseImage',
  调色参考: 'refStyle',
  调色参考图: 'refStyle',
  风格参考: 'refStyle',
  风格参考图: 'refStyle',
  风格图: 'refStyle',
  配色参考: 'refStyle',
  源视频: 'srcVideo',
  原视频: 'srcVideo',
  主视频: 'srcVideo',
  待处理视频: 'srcVideo',
  人物视频: 'srcVideo',
  目标视频: 'srcVideo',
  驱动音轨: 'driveAudio',
  驱动音频: 'driveAudio',
  口型音频: 'driveAudio',
  对口型音频: 'driveAudio',
  配音轨: 'driveAudio',
  配音: 'driveAudio',
  角色: 'refChar',
  角色图: 'refChar',
  角色参考: 'refChar',
  人物图: 'refChar',
  人物参考: 'refChar',
  人脸: 'refChar',
  人脸图: 'refChar',
  '角色/人脸': 'refChar',
}

export const SLOT_ZH_LABEL: Record<string, string> = {
  startFrame: '首帧',
  endFrame: '尾帧',
  refImage: '参考图',
  refVideo: '参考视频',
  refAudio: '参考音频',
  baseImage: '底图',
  refStyle: '调色参考',
  srcVideo: '源视频',
  driveAudio: '驱动音轨',
  refChar: '角色/人脸',
}

const ORDINAL_SLOT_CN: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6,
}

export function normalizeSlotKey(rawSlot: string | undefined | null, targetNode?: WorkflowNode): string | undefined {
  if (!rawSlot) return undefined
  let key = rawSlot.trim().replace(/\s+/g, '').replace(/^的+/, '')
  if (!key) return undefined
  key = key.replace(/(?:接入点|输入点|连接点|端口|槽位|入口|输入口|输入|位置|里面|里|上|中)+$/g, '')
  if (!key) return undefined

  // 支持按序数引用接入点（例如“第2个接入点” → video.generate 的 endFrame）
  if (targetNode) {
    const ordM = key.match(/^(?:第)?([1-6一二三四五六])(?:个|号)?$/)
    if (ordM) {
      const idx = /^\d$/.test(ordM[1]) ? Number(ordM[1]) : ORDINAL_SLOT_CN[ordM[1]]
      const nonActionParams = getToolInputParams(targetNode).filter((p) => !p.action)
      if (idx && idx >= 1 && idx <= nonActionParams.length) {
        return nonActionParams[idx - 1].key
      }
    }
  }

  const mapped = SLOT_ALIAS[key.toLowerCase()] || SLOT_ALIAS[key] || key
  if (!targetNode) return mapped

  const params = getToolInputParams(targetNode)
  if (params.some((p) => p.key === mapped)) return mapped

  // 严禁将 refStyle（风格/调色参考）静默降级为 refImage，防止把风格参考图误接进生图主体参考污染人物/构图；
  // 保持精确语义 'refStyle' 交由执行器与连线守卫明确拒绝不兼容槽位（仅 image.process/color_grade 接收）。
  if (mapped === 'refStyle') {
    return 'refStyle'
  }

  // 模态容错：例如把 startFrame 误传给只有 refImage 的生图节点
  if ((mapped === 'startFrame' || mapped === 'endFrame' || mapped === 'baseImage') &&
      params.some((p) => p.key === 'refImage')) {
    return 'refImage'
  }
  if (mapped === 'refImage' && params.some((p) => p.key === 'baseImage')) {
    return 'baseImage'
  }
  return undefined
}

export function sanitizeRefLabel(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/[\r\n@]+/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned || '未命名素材'
}

/**
 * 连线替换 / 移除时同步维护提示词中的 @素材名 引用与 params.refs 数组。
 * - newNode != null：将旧 @引用（含 @旧标题 / @ref.title / @图N）原地替换为 @新标题
 * - newNode == null：干净移除旧 @引用与对应 ref 记录
 */
export function syncPromptRefOnRewire(
  rawPrompt: string,
  rawRefs: WorkflowPromptRef[] | undefined,
  oldNode: WorkflowNode | null,
  newNode: WorkflowNode | null,
): { prompt: string; refs: WorkflowPromptRef[] } {
  let prompt = rawPrompt || ''
  const refs = Array.isArray(rawRefs) ? rawRefs.map((r) => ({ ...r })) : []
  if (!oldNode) return { prompt, refs }

  const matchRef = refs.find((r) => r.wfNodeId === oldNode.id)
  const oldLabels = new Set<string>()
  if (oldNode.title?.trim()) oldLabels.add(sanitizeRefLabel(oldNode.title))
  if (matchRef?.title?.trim()) oldLabels.add(sanitizeRefLabel(matchRef.title))

  const nextTitle = newNode ? sanitizeRefLabel(newNode.title) : ''
  const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  for (const label of oldLabels) {
    if (!label) continue
    const re = new RegExp(`@${escapeRe(label)}(?=[\\s，。！？、,.!?;；]|$)`, 'g')
    if (newNode) {
      prompt = prompt.replace(re, `@${nextTitle}`)
    } else {
      prompt = prompt.replace(re, '').replace(/[ \t]{2,}/g, ' ').trim()
    }
  }

  if (matchRef) {
    const legacyRe = new RegExp(`@图${matchRef.n}(?![\\d])`, 'g')
    if (newNode) {
      prompt = prompt.replace(legacyRe, `@${nextTitle}`)
    } else {
      prompt = prompt.replace(legacyRe, '').replace(/[ \t]{2,}/g, ' ').trim()
    }
  }

  const nextRefs = refs.filter((r) => r.wfNodeId !== oldNode.id)
  if (newNode && matchRef) {
    const exists = nextRefs.some((r) => r.wfNodeId === newNode.id)
    if (!exists) {
      nextRefs.push({ n: matchRef.n, wfNodeId: newNode.id, title: nextTitle })
    }
  }

  return { prompt, refs: nextRefs }
}
