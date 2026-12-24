import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { MoreHorizontal } from 'lucide-react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { computeGroupFrameRect } from '../utils/cameraFraming'

interface Props {
  onStartDragGroup: (groupId: string, nodeIds: string[], e: React.MouseEvent) => void
}

/**
 * 纯粹视觉分组层（零业务逻辑耦合）：
 * - 分组仅承担空间归类职责：命名、整组拖拽、双击聚焦、折叠收纳、解散；
 * - 常态顶条零按钮（仅名称 + 数量），悬停才淡现「···」展开 3 项容器操作。
 */
export default function GroupFrameLayer({ onStartDragGroup }: Props) {
  const {
    nodes,
    groups,
    expandedIds,
    collapsedGroups,
    framedPulse,
    setSelectedIds,
    requestCamera,
    renameGroup,
    toggleGroupCollapse,
    ungroup,
  } = useCanvasGraphStore()

  const { sendNodesToTimeline } = useCanvasUiStore()
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [labelDraft, setLabelDraft] = useState('')
  const [menuGroupId, setMenuGroupId] = useState<string | null>(null)

  useEffect(() => {
    if (!menuGroupId) return
    const close = () => setMenuGroupId(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menuGroupId])

  return (
    <>
      {groups.map((g) => {
        const box = computeGroupFrameRect(g.nodeIds, nodes, expandedIds)
        if (!box) return null
        const collapsed = Boolean(collapsedGroups[g.id])
        const isPulsing = framedPulse?.kind === 'group' && framedPulse.ids.includes(g.id)

        if (collapsed) {
          return (
            <div
              key={g.id}
              className="fc-group-collapsed"
              style={{ transform: `translate3d(${box.x}px, ${box.y}px, 0)` }}
              onClick={(e) => {
                e.stopPropagation()
                toggleGroupCollapse(g.id)
                window.requestAnimationFrame(() =>
                  window.requestAnimationFrame(() => {
                    requestCamera({ kind: 'focus_group', groupId: g.id })
                  }),
                )
              }}
            >
              <strong>{g.label}</strong>
              <span className="fc-group-count tabular">{box.count}</span>
            </div>
          )
        }

        return (
          <div
            key={g.id}
            className={`fc-group-frame ${isPulsing ? 'is-framed-pulse' : ''} ${
              menuGroupId === g.id ? 'is-menu-open' : ''
            }`}
            style={{
              transform: `translate3d(${box.x}px, ${box.y}px, 0)`,
              width: box.w,
              height: box.h,
            }}
          >
            <div
              className={`fc-group-bar ${menuGroupId === g.id ? 'is-menu-open' : ''}`}
              onMouseDown={(e) => {
                if ((e.target as HTMLElement).closest('button, input, .fc-group-pop')) return
                e.stopPropagation()
                onStartDragGroup(g.id, g.nodeIds, e)
              }}
              onDoubleClick={(e) => {
                if ((e.target as HTMLElement).closest('button, input, .fc-group-pop')) return
                e.stopPropagation()
                setSelectedIds(g.nodeIds)
                requestCamera({ kind: 'focus_group', groupId: g.id, toggleReturn: true })
              }}
            >
              {editingGroupId === g.id ? (
                <input
                  className="fc-group-input"
                  value={labelDraft}
                  autoFocus
                  onChange={(e) => setLabelDraft(e.target.value)}
                  onBlur={() => {
                    renameGroup(g.id, labelDraft)
                    setEditingGroupId(null)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      renameGroup(g.id, labelDraft)
                      setEditingGroupId(null)
                    }
                    if (e.key === 'Escape') setEditingGroupId(null)
                  }}
                />
              ) : (
                <span className="fc-group-title">{g.label}</span>
              )}

              <span className="fc-group-count tabular">{box.count}</span>

              <div className="fc-group-pop-wrap fc-group-hover-only" onMouseDown={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="fc-group-act is-icon"
                  aria-label="分组菜单"
                  onClick={(e) => {
                    e.stopPropagation()
                    setMenuGroupId(menuGroupId === g.id ? null : g.id)
                  }}
                >
                  <MoreHorizontal size={12} />
                </button>

                <AnimatePresence>
                  {menuGroupId === g.id && (() => {
                    const groupVideos = nodes.filter(
                      (n) => g.nodeIds.includes(n.id) && n.kind === 'VIDEO' && Boolean(n.outputUrl),
                    )
                    return (
                      <motion.div
                        className="fc-group-pop"
                        initial={{ opacity: 0, y: -4, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.96 }}
                        transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setMenuGroupId(null)
                            setLabelDraft(g.label)
                            setEditingGroupId(g.id)
                          }}
                        >
                          重命名
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuGroupId(null)
                            toggleGroupCollapse(g.id)
                          }}
                        >
                          折叠
                        </button>
                        {groupVideos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setMenuGroupId(null)
                              sendNodesToTimeline(groupVideos.map((v) => v.id))
                            }}
                          >
                            送剪辑台
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setMenuGroupId(null)
                            ungroup(g.id)
                          }}
                        >
                          解散
                        </button>
                      </motion.div>
                    )
                  })()}
                </AnimatePresence>
              </div>
            </div>
          </div>
        )
      })}
    </>
  )
}
