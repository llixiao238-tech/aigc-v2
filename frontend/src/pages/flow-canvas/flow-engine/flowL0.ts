import { getAnyPlayingMediaNodeId, getNodeMediaEl } from '../components/VideoInlineScrubber'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'

const MARK_RE = /^(?:标记|打标|打点|标一下|这里标记|标记入点|标记出点|打入点|打出点)[。，！!、\s]*$/
// 收敛高危确认词：移除模糊口语「好/行/可以/就这个」，避免头脑风暴误触发扣费运行或删除
const CONFIRM_RE = /^(?:确认|确定|好的确认|执行|开始运行|确认删除|确认运行|确认执行)[。，！!、\s]*$/
const CANCEL_RE = /^(?:取消|算了|不用了|不要了|别删|别跑|撤销确认)[。，！!、\s]*$/
const UNDO_RE =
  /^(?:撤销|撤回|撤销上一步|撤回上一步|撤销一步|撤回一步|回退|回退一步|退回上一步|退一步|返回上一步|undo)[。，！!、\s]*$/i
const REDO_RE = /^(?:重做|重做上一步|恢复上一步|redo)[。，！!、\s]*$/i

// 零歧义高频本地视口与媒体播控手势（纯本地即时响应，不烧 LLM Token）
const ZOOM_IN_RE = /^(?:放大|放大画布|放大一点|放大些|拉近|拉近一点|放大视图)[。，！!、\s]*$/
const ZOOM_OUT_RE = /^(?:缩小|缩小画布|缩小一点|缩小些|拉远|拉远一点|缩小视图)[。，！!、\s]*$/
const RESET_ZOOM_RE = /^(?:重置缩放|恢复缩放|默认缩放|100%|百分百)[。，！!、\s]*$/i
const FIT_ALL_RE =
  /^(?:全览|画布全览|适应画布|适配画布|适应视图|适配视图|适应屏幕|看全图|看全部|总览|全景视图|显示全部)[。，！!、\s]*$/
const PLAY_RE = /^(?:播放|继续播放|开始播放|播一下|播吧|play)[。，！!、\s]*$/i
const PAUSE_RE = /^(?:暂停|暂停播放|停一下|先暂停|停|停下|停止|pause|stop)[。，！!、\s]*$/i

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

export interface L0HandleOptions {
  /** 协调器当前有在途执行或排队任务时为 true；写画布/改 Undo 栈的手势跳过直出、交由 FIFO 序列化 */
  isBusy?: boolean
}

/** 快速判断一句话是否为写类 L0 手势（用于在 FIFO 排队合并时避免把“撤销/重做/标记”拼进前一句 LLM 指令） */
export function isCanvasFlowL0WriteGesture(text: string): boolean {
  const clean = text.trim()
  if (!clean) return false
  return UNDO_RE.test(clean) || REDO_RE.test(clean) || MARK_RE.test(clean)
}

let lastMarkAtMs = -Infinity

/**
 * <10ms L0 确定性操作系统手势（仅保留极简零歧义手势，绝不做业务正则拦截）：
 * - 严禁在 interim=true 中间态写盘或改动任何画布状态（彻底根除 MARK_RE 中间帧误写）
 * - 画布写操作（打点 / 确认 / 换另一个 / 撤销 / 重做）在 activeTurn 忙时跳过，交 FIFO 队列顺序执行
 * - 纯只读视口与播控手势（放大 / 缩小 / 适应画布 / 全览 / 播放 / 暂停）实时响应零开销
 */
export function tryHandleCanvasFlowL0(
  text: string,
  isInterim: boolean,
  opts?: L0HandleOptions,
): L0HandleResult {
  // 严格禁止 interim 中间态触发任何画布写入或副作用
  if (isInterim) return { handled: false }

  const clean = text.trim()
  if (!clean) return { handled: false }

  const isBusy = Boolean(opts?.isBusy)
  const f = useCanvasFlowStore.getState()
  const g = useCanvasGraphStore.getState()
  const ui = useCanvasUiStore.getState()

  // 1. 待确认安全闸门（取消随时可用；确认在空闲时直出避免并发写）
  if (f.pendingConfirm) {
    if (CANCEL_RE.test(clean)) {
      const pc = f.pendingConfirm
      f.resetTransientConfirm()
      pc.onCancel?.()
      return { handled: true, path: 'L0-cmd', reply: '已取消' }
    }
    if (!isBusy && CONFIRM_RE.test(clean)) {
      const pc = f.pendingConfirm
      f.resetTransientConfirm()
      pc.onConfirm()
      return { handled: true, path: 'L0-cmd', reply: `已${pc.confirmLabel}` }
    }
  }

  // 2. 零歧义纯本地视口控制（不改图谱、不碰 Undo 栈，随时安全直出）
  if (ZOOM_IN_RE.test(clean)) {
    g.requestCamera({ kind: 'zoom_in' })
    return { handled: true, path: 'L0-cmd', reply: '' }
  }
  if (ZOOM_OUT_RE.test(clean)) {
    g.requestCamera({ kind: 'zoom_out' })
    return { handled: true, path: 'L0-cmd', reply: '' }
  }
  if (RESET_ZOOM_RE.test(clean)) {
    g.requestCamera({ kind: 'reset_zoom' })
    return { handled: true, path: 'L0-cmd', reply: '' }
  }
  if (FIT_ALL_RE.test(clean)) {
    g.requestCamera({ kind: 'fit_all' })
    return { handled: true, path: 'L0-cmd', reply: '' }
  }

  // 3. 零歧义本地音视频播控（仅在真实存在可播/在播媒体元素时接管，绝不误吞普通对话）
  if (PAUSE_RE.test(clean)) {
    const playingId = getAnyPlayingMediaNodeId()
    const fallbackId = ui.heroPreviewNodeId || f.focusNodeId || g.selectedIds[0] || null
    const targetId = playingId || fallbackId
    const mEl = targetId ? getNodeMediaEl(targetId) : null
    if (mEl && !mEl.paused) {
      mEl.pause()
      return { handled: true, path: 'L0-cmd', reply: '' }
    }
  }
  if (PLAY_RE.test(clean)) {
    const fallbackId = ui.heroPreviewNodeId || f.focusNodeId || g.selectedIds[0] || null
    let targetNode = fallbackId
      ? g.nodes.find((n) => n.id === fallbackId && (n.kind === 'VIDEO' || n.kind === 'AUDIO') && Boolean(n.outputUrl))
      : null
    if (!targetNode) {
      const playable = g.nodes.filter((n) => (n.kind === 'VIDEO' || n.kind === 'AUDIO') && Boolean(n.outputUrl))
      if (playable.length === 1) targetNode = playable[0]
    }
    const mEl = targetNode ? getNodeMediaEl(targetNode.id) : null
    if (mEl) {
      void mEl.play().catch(() => {})
      return { handled: true, path: 'L0-cmd', reply: '' }
    }
  }

  // 以下均为会修改图状态 / Undo 栈或选中上下文的写手势：在 activeTurn 忙时让路给 FIFO 顺序执行
  if (isBusy) return { handled: false }

  // 4. 实时语音打点（仅 final 触发，900ms 防重抖，杜绝 interim 误写盘）
  if (MARK_RE.test(clean)) {
    const now = performance.now()
    if (now - lastMarkAtMs < 900) return { handled: true, path: 'L0-mark', reply: '' }
    const playingId = getAnyPlayingMediaNodeId()
    const fallbackId = ui.heroPreviewNodeId || f.focusNodeId || g.selectedIds[0] || null
    const targetId = playingId || fallbackId
    const targetNode = targetId
      ? g.nodes.find((n) => n.id === targetId && (n.kind === 'VIDEO' || n.kind === 'AUDIO'))
      : null
    if (!targetNode) return { handled: false }

    lastMarkAtMs = now
    const mEl = getNodeMediaEl(targetNode.id)
    const sec = Number((mEl?.currentTime ?? 0).toFixed(2))
    const wantsExplicitIn = /^(?:标记入点|打入点)/.test(clean)
    const wantsExplicitOut = /^(?:标记出点|打出点)/.test(clean)
    if (wantsExplicitIn || (!wantsExplicitOut && (targetNode.markInSec == null || targetNode.markOutSec != null))) {
      g.setNodeVideoMark(targetNode.id, 'in', sec)
      const reply = `已标记入点 ${sec.toFixed(1)}s`
      ui.showToast(reply)
      return { handled: true, path: 'L0-mark', reply }
    } else {
      g.setNodeVideoMark(targetNode.id, 'out', sec)
      const inSec = targetNode.markInSec
      const reply =
        inSec != null
          ? `已锁定区间 [${Math.min(inSec, sec).toFixed(1)}s – ${Math.max(inSec, sec).toFixed(1)}s]`
          : `已标记出点 ${sec.toFixed(1)}s`
      ui.showToast(reply)
      return { handled: true, path: 'L0-mark', reply }
    }
  }

  // 5. 数字候选点选
  if (Object.keys(f.candidateBadges).length > 0) {
    const bare = clean.replace(/[。，！!、\s]/g, '')
    const pick = PICK_NUM_MAP[bare]
    if (pick) {
      const hitEntry = Object.entries(f.candidateBadges).find(([, num]) => num === pick)
      if (hitEntry) {
        const [nodeId] = hitEntry
        f.setCandidateBadges({})
        if (f.status === 'clarifying') f.setStatus('idle')
        f.setFocusNodeId(nodeId)
        g.setSelectedIds([nodeId])
        g.requestCamera({ kind: 'focus', nodeIds: [nodeId] })
        return { handled: true, path: 'L0-cmd', reply: `已选中候选 ${pick}` }
      }
    }
  }

  // 7. 全局撤销 / 重做（时间轴剪辑抽屉打开时放行，避免静默误撤主画布）
  if (UNDO_RE.test(clean)) {
    if (ui.timelineOpen) return { handled: false }
    const hadUndo = g.undoStack.length > 0
    g.undo()
    if (hadUndo) ui.showToast('已撤销')
    return { handled: true, path: 'L0-cmd', reply: '' }
  }
  if (REDO_RE.test(clean)) {
    if (ui.timelineOpen) return { handled: false }
    const hadRedo = g.redoStack.length > 0
    g.redo()
    if (hadRedo) ui.showToast('已重做')
    return { handled: true, path: 'L0-cmd', reply: '' }
  }

  return { handled: false }
}
