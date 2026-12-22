import { getAnyPlayingVideoNodeId, getNodeVideoEl } from '../components/VideoInlineScrubber'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import type { FlowVisualSwatch } from '../types'

const MARK_RE = /^(?:标记|打标|打点|标一下|这里标记)[。，！!、\s]*$/
const CONFIRM_RE = /^(?:确认|确定|好的确认|执行|就这个|开始吧|开始运行|确认删除|确认运行|可以|行|好)[。，！!、\s]*$/
const CANCEL_RE = /^(?:取消|算了|不用了|不要了|别删|别跑|撤销确认)[。，！!、\s]*$/
const UNDO_RE = /^(?:撤销|撤回|回退一步|退回上一步|undo)[。，！!、\s]*$/i
const REDO_RE = /^(?:重做|恢复上一步|redo)[。，！!、\s]*$/i
const ALT_RE = /^(?:换另一个|换一个|不是这个|不对换一个|另一个)[。，！!、\s]*$/

const PICK_NUM_MAP: Record<string, number> = {
  '1': 1, 一: 1, 第一个: 1, 第一张: 1, 选一: 1, 选1: 1,
  '2': 2, 二: 2, 两: 2, 第二个: 2, 第二张: 2, 选二: 2, 选2: 2,
  '3': 3, 三: 3, 第三个: 3, 第三张: 3, 选三: 3, 选3: 3,
  '4': 4, 四: 4, 第四个: 4, 第四张: 4, 选四: 4, 选4: 4,
  '5': 5, 五: 5, 第五个: 5, 第五张: 5, 选五: 5, 选5: 5,
}

export interface L0HandleResult {
  handled: boolean
  path?: 'L0' | 'L0-cmd' | 'L0-mark'
  reply?: string
}

let lastMarkAtMs = 0

/** 挑选视觉澄清色卡并自动注入当前焦点节点提示词 */
export function applyVisualSwatchPick(swatch: FlowVisualSwatch): string {
  const f = useCanvasFlowStore.getState()
  const g = useCanvasGraphStore.getState()
  const anchorId = f.clarifySwatches?.anchorNodeId || f.focusNodeId || g.selectedIds[0] || null
  const target = anchorId ? g.nodes.find((n) => n.id === anchorId && n.type === 'tool') : null
  const snippet = swatch.promptSnippet || swatch.label

  if (target && target.params) {
    const cur = (target.params.prompt || '').trim()
    const nextPrompt = cur ? `${cur}，${snippet}` : snippet
    g.updateNodeParams(target.id, { prompt: nextPrompt })
    g.setSelectedIds([target.id])
    g.setExpandedIds(Array.from(new Set([...g.expandedIds, target.id])))
  }
  f.setClarifySwatches(null)
  f.setStatus('idle')
  return `已选「${swatch.label}」${target ? `并写入 ${target.title}` : ''}`
}

/**
 * <10ms L0 确定性操作系统手势（仅保留极简零歧义手势，绝不做业务正则拦截）：
 * 1. 实时语音「标记」：支持 interim 阶段触发，读取当前播放视频的精确秒数落入 mark_in / mark_out
 * 2. 10s Soft-Commit「换另一个」
 * 3. 安全闸门「确认 / 取消」
 * 4. 视觉澄清色卡或数字候选「第一个 ~ 第五个 / 1~5」
 * 5. 全局「撤销 / 重做」
 */
export function tryHandleCanvasFlowL0(text: string, isInterim: boolean): L0HandleResult {
  const clean = text.trim()
  if (!clean) return { handled: false }

  const f = useCanvasFlowStore.getState()
  const g = useCanvasGraphStore.getState()
  const ui = useCanvasUiStore.getState()

  // 1. 实时语音打点（interim & final 均可 <10ms 捕获，900ms 防重抖）
  if (MARK_RE.test(clean)) {
    const now = performance.now()
    if (now - lastMarkAtMs < 900) return { handled: true, path: 'L0-mark', reply: '' }
    const playingId = getAnyPlayingVideoNodeId()
    const fallbackId = ui.heroPreviewNodeId || f.focusNodeId || g.selectedIds[0] || null
    const targetId = playingId || fallbackId
    const targetNode = targetId ? g.nodes.find((n) => n.id === targetId && n.kind === 'VIDEO') : null
    if (!targetNode) return { handled: false }

    lastMarkAtMs = now
    const vEl = getNodeVideoEl(targetNode.id)
    const sec = Number((vEl?.currentTime ?? 0).toFixed(2))
    if (targetNode.markInSec == null || targetNode.markOutSec != null) {
      g.setNodeVideoMark(targetNode.id, 'in', sec)
      const reply = `已标记入点 ${sec.toFixed(1)}s`
      ui.showToast(reply)
      return { handled: true, path: 'L0-mark', reply }
    } else {
      g.setNodeVideoMark(targetNode.id, 'out', sec)
      const a = Math.min(targetNode.markInSec, sec).toFixed(1)
      const b = Math.max(targetNode.markInSec, sec).toFixed(1)
      const reply = `已锁定区间 [${a}s – ${b}s]`
      ui.showToast(reply)
      return { handled: true, path: 'L0-mark', reply }
    }
  }

  // 以下手势仅在 final 阶段执行
  if (isInterim) return { handled: false }

  // 2. 待确认安全闸门
  if (f.pendingConfirm) {
    if (CONFIRM_RE.test(clean)) {
      const pc = f.pendingConfirm
      f.setPendingConfirm(null)
      f.setDangerPreviewIds([])
      f.setReadyRunIds([])
      f.setStatus('idle')
      pc.onConfirm()
      return { handled: true, path: 'L0-cmd', reply: `已${pc.confirmLabel}` }
    }
    if (CANCEL_RE.test(clean)) {
      const pc = f.pendingConfirm
      f.setPendingConfirm(null)
      f.setDangerPreviewIds([])
      f.setReadyRunIds([])
      f.setStatus('idle')
      pc.onCancel?.()
      return { handled: true, path: 'L0-cmd', reply: '已取消' }
    }
  }

  // 3. 10s Soft-Commit 换另一个
  if (f.softCommitAlt && Date.now() <= f.softCommitAlt.expiresAt && ALT_RE.test(clean)) {
    const alt = f.softCommitAlt
    f.setSoftCommitAlt(null)
    const msg = alt.applyAlternative()
    return { handled: true, path: 'L0', reply: msg }
  }

  // 4. 视觉色卡或数字候选点选（仅纯指代词或含匹配色卡名）
  if (f.clarifySwatches && f.clarifySwatches.swatches.length > 0) {
    const bare = clean.replace(/[。，！!、\s]/g, '')
    const directIdx = PICK_NUM_MAP[bare]
    if (directIdx) {
      const hit = f.clarifySwatches.swatches.find((s) => s.index === directIdx)
      if (hit) {
        return { handled: true, path: 'L0-cmd', reply: applyVisualSwatchPick(hit) }
      }
    }
    const labelHit = f.clarifySwatches.swatches.find(
      (s) => bare === s.label || (bare.length <= 10 && bare.includes(s.label)),
    )
    if (labelHit && bare.length <= 10) {
      return { handled: true, path: 'L0-cmd', reply: applyVisualSwatchPick(labelHit) }
    }
  }

  if (Object.keys(f.candidateBadges).length > 0) {
    const bare = clean.replace(/[。，！!、\s]/g, '')
    const pick = PICK_NUM_MAP[bare]
    if (pick) {
      const hitEntry = Object.entries(f.candidateBadges).find(([, num]) => num === pick)
      if (hitEntry) {
        const [nodeId] = hitEntry
        f.setCandidateBadges({})
        f.setFocusNodeId(nodeId)
        g.setSelectedIds([nodeId])
        g.requestCamera({ kind: 'focus', nodeIds: [nodeId] })
        return { handled: true, path: 'L0-cmd', reply: `已选中候选 ${pick}` }
      }
    }
  }

  // 5. 全局撤销 / 重做
  if (UNDO_RE.test(clean)) {
    g.undo()
    return { handled: true, path: 'L0-cmd', reply: '已撤销' }
  }
  if (REDO_RE.test(clean)) {
    g.redo()
    return { handled: true, path: 'L0-cmd', reply: '已重做' }
  }

  return { handled: false }
}
