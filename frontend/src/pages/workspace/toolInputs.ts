import { findToolById, type ModalityKind } from './atomicTools'
import type { WorkflowNode } from './types'

/** 节点的单个接入参数：key 稳定标识（写入 params.inputs），label 展示名，modality 决定可接入的素材模态 */
export interface ToolInputParam {
  key: string
  label: string
  modality: ModalityKind
  /** 特殊动作（如涂抹蒙版）：不接文件，点击直接进入绘制 */
  action?: 'paint'
  /** 允许接入多个输入（参考图 / 参考视频 / 参考音频）：这一行横向排列多份素材 */
  multiple?: boolean
}

export interface ToolInputBinding {
  param: ToolInputParam
  /** 已接入的上游节点：允许多输入的参数会有多个，单选参数最多一个 */
  nodes: WorkflowNode[]
}

const p = (
  key: string,
  label: string,
  modality: ModalityKind,
  opts?: { action?: 'paint'; multiple?: boolean },
): ToolInputParam => ({ key, label, modality, ...opts })

/** 各工具的接入参数（按运行时的参考顺序排列：首帧 / 尾帧在前，其次参考图 / 参考视频 / 参考音频） */
const INPUTS_BY_TOOL: Record<string, ToolInputParam[]> = {
  'video.generate': [
    p('startFrame', '首帧', 'IMAGE'),
    p('endFrame', '尾帧', 'IMAGE'),
    p('refImage', '参考图', 'IMAGE', { multiple: true }),
    p('refVideo', '参考视频', 'VIDEO', { multiple: true }),
    p('refAudio', '参考音频', 'AUDIO', { multiple: true }),
  ],
  'image.generate': [p('refImage', '参考图', 'IMAGE', { multiple: true })],
  'threed.generate': [p('refImage', '参考图', 'IMAGE', { multiple: true })],
  'audio.tts': [p('refAudio', '参考音频', 'AUDIO', { multiple: true })],
  'audio.music': [p('refAudio', '参考音频', 'AUDIO', { multiple: true })],
  'audio.sfx': [p('refAudio', '参考音频', 'AUDIO', { multiple: true })],
  'text.llm': [
    p('refDoc', '参考文档', 'DOCUMENT', { multiple: true }),
    p('refImage', '参考图', 'IMAGE', { multiple: true }),
  ],
  'image.edit': [p('baseImage', '底图', 'IMAGE'), p('mask', '涂抹蒙版', 'IMAGE', { action: 'paint' })],
  'video.edit': [p('srcVideo', '源视频', 'VIDEO'), p('mask', '区域蒙版', 'IMAGE', { action: 'paint' })],
  'video.lipsync': [p('srcVideo', '人物视频', 'VIDEO'), p('driveAudio', '驱动音轨', 'AUDIO')],
  'video.character_drive': [p('driveVideo', '驱动视频', 'VIDEO')],
  'video.face_swap': [p('targetVideo', '目标视频', 'VIDEO'), p('faceImage', '人脸参考', 'IMAGE')],
  'video.subtitle': [p('srcVideo', '源视频', 'VIDEO'), p('subtitleDoc', '字幕文档', 'DOCUMENT')],
}

export function getToolInputParams(node: WorkflowNode): ToolInputParam[] {
  const byTool = node.toolId ? INPUTS_BY_TOOL[node.toolId] : undefined
  if (byTool) return byTool
  const slot = node.toolId ? findToolById(node.toolId)?.slots[0] : undefined
  return [p('src', slot || '输入源', node.kind)]
}

export function nodeMatchesModality(node: WorkflowNode, modality: ModalityKind) {
  if (node.kind === modality) return true
  if (modality === 'IMAGE') return node.kind === '3D'
  if (modality === 'VIDEO') return node.kind === 'EDIT'
  return false
}

/** 兼容历史数据（单个 ID 字符串）与新的多值绑定 */
export function inputBindingIds(value: string | string[] | undefined): string[] {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

/** 把接到该节点的上游按接入参数细分：显式绑定优先，其余按模态顺序自动落位（多输入参数可收多条） */
export function resolveInputBindings(node: WorkflowNode, upstream: WorkflowNode[]): ToolInputBinding[] {
  const inputs = node.params?.inputs || {}
  const taken = new Set<string>()
  const bindings: ToolInputBinding[] = getToolInputParams(node).map((param) => {
    const hits = inputBindingIds(inputs[param.key])
      .map((id) => upstream.find((u) => u.id === id))
      .filter((u): u is WorkflowNode => Boolean(u))
    hits.forEach((u) => taken.add(u.id))
    return { param, nodes: hits }
  })
  const rest = upstream.filter((u) => !taken.has(u.id))
  for (const b of bindings) {
    if (b.param.action) continue
    if (!b.param.multiple && b.nodes.length) continue
    // 单输入参数只补一条；允许多输入的参数把同模态的剩余上游全部收进这一行
    for (;;) {
      const i = rest.findIndex((u) => nodeMatchesModality(u, b.param.modality))
      if (i < 0) break
      b.nodes.push(rest[i])
      rest.splice(i, 1)
      if (!b.param.multiple) break
    }
  }
  return bindings
}
