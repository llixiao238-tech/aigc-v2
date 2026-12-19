import {
  canonicalToolId,
  findToolById,
  isProcessTool,
  resolveProcessSubTool,
  type ModalityKind,
} from './atomicTools'
import { getNodeModality, isContainerType, type WorkflowNode, type WorkspaceNode } from './types'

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

/** 各一级工具的接入参数（按运行时的参考顺序排列） */
const INPUTS_BY_TOOL: Record<string, ToolInputParam[]> = {
  'video.generate': [
    p('startFrame', '首帧', 'IMAGE'),
    p('endFrame', '尾帧', 'IMAGE'),
    p('refImage', '参考图', 'IMAGE', { multiple: true }),
    p('refVideo', '参考视频', 'VIDEO', { multiple: true }),
    p('refAudio', '参考音频', 'AUDIO', { multiple: true }),
  ],
  'image.generate': [p('refImage', '参考图', 'IMAGE', { multiple: true })],
  'audio.tts': [p('refAudio', '参考音频', 'AUDIO', { multiple: true })],
  'audio.music': [p('refAudio', '参考音频', 'AUDIO', { multiple: true })],
  'audio.sfx': [p('refAudio', '参考音频', 'AUDIO', { multiple: true })],
}

/** 图像处理节点各二级工具的接入参数（切换二级工具时与接入参数栏、右侧编辑栏实时双向同步） */
const IMAGE_PROCESS_INPUTS: Record<string, ToolInputParam[]> = {
  edit: [p('baseImage', '底图', 'IMAGE'), p('refImage', '参考图', 'IMAGE', { multiple: true })],
  outpaint: [p('baseImage', '底图', 'IMAGE'), p('refImage', '参考图', 'IMAGE', { multiple: true })],
  upscale: [p('baseImage', '底图', 'IMAGE')],
  crop: [p('baseImage', '底图', 'IMAGE')],
  color_grade: [p('baseImage', '底图', 'IMAGE'), p('refStyle', '调色参考', 'IMAGE')],
  relight: [p('baseImage', '底图', 'IMAGE')],
}

/** 视频处理节点各二级工具的接入参数 */
const VIDEO_PROCESS_INPUTS: Record<string, ToolInputParam[]> = {
  edit: [p('srcVideo', '源视频', 'VIDEO'), p('refImage', '参考图', 'IMAGE', { multiple: true })],
  enhance: [p('srcVideo', '源视频', 'VIDEO')],
  lipsync: [p('srcVideo', '人物视频', 'VIDEO'), p('driveAudio', '驱动音轨', 'AUDIO')],
  character_drive: [p('srcVideo', '目标视频', 'VIDEO'), p('refChar', '角色/人脸', 'IMAGE')],
  crop: [p('srcVideo', '源视频', 'VIDEO')],
}

export function getToolInputParams(node: WorkflowNode): ToolInputParam[] {
  const cId = canonicalToolId(node.toolId)
  if (isProcessTool(cId)) {
    const sub = resolveProcessSubTool(node.toolId, node.params?.extra?.subTool)
    if (cId === 'image.process') {
      return IMAGE_PROCESS_INPUTS[sub?.id || 'edit'] || IMAGE_PROCESS_INPUTS.edit
    }
    if (cId === 'video.process') {
      return VIDEO_PROCESS_INPUTS[sub?.id || 'edit'] || VIDEO_PROCESS_INPUTS.edit
    }
  }
  const byTool = cId ? INPUTS_BY_TOOL[cId] : undefined
  if (byTool) return byTool
  const slot = node.toolId ? findToolById(node.toolId)?.slots[0] : undefined
  return [p('src', slot || '输入源', node.kind)]
}

export function nodeMatchesModality(node: WorkflowNode, modality: ModalityKind) {
  if (node.kind === modality) return true
  if (modality === 'VIDEO') return node.kind === 'EDIT'
  return false
}

/** 根据节点当前的接入参数，返回提示词 @ 引用允许出现的素材模态（去重，排除绘制等动作型参数） */
export function getAllowedRefModalities(node: WorkflowNode): ModalityKind[] {
  const set = new Set<ModalityKind>()
  for (const param of getToolInputParams(node)) {
    if (param.action) continue
    set.add(param.modality)
  }
  return Array.from(set)
}

/** 判断一条项目素材是否符合指定模态集合（与画布连线规则一致：VIDEO 兼容 EDIT 剪辑成片） */
export function materialMatchesModalities(mat: WorkspaceNode, allowed: ModalityKind[]): boolean {
  if (isContainerType(mat.nodeType)) return false
  if (!allowed.length) return false
  const m = getNodeModality(mat)
  return allowed.some((target) => m === target || (target === 'VIDEO' && m === 'EDIT'))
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
