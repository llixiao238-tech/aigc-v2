/**
 * 节点浮层互斥：同一时间只允许一个二级浮层（模型选择、生成设置等）展开。
 * 各浮层用自己的实例 ID 订阅，别的浮层打开时自动收起。
 */
type Listener = (activeId: string | null) => void

let activeId: string | null = null
const listeners = new Set<Listener>()

const emit = () => listeners.forEach((l) => l(activeId))

export const nodePopover = {
  open(id: string) {
    activeId = id
    emit()
  },
  close(id: string) {
    if (activeId !== id) return
    activeId = null
    emit()
  },
  subscribe(l: Listener) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },
}
