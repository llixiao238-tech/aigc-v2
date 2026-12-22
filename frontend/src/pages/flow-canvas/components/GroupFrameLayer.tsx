import { useState } from 'react'
import { ArrowLeftRight, Pencil, Play, X } from 'lucide-react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { computeGroupFrameRect } from '../utils/cameraFraming'
import { getGroupPlayableVideoIds, hasGroupPairRelation } from '../utils/nodeDerivation'

interface Props {
  onStartDragGroup: (groupId: string, nodeIds: string[], e: React.MouseEvent) => void
}

/**
 * 统一画布分组层（零业务枚举硬编码）：
 * - 普通分组：「折叠 / 解散（拆框保节点）」
 * - 草稿分组（draft: true）：「草稿微标 + 折叠 + × 一键清场（仅删未转正草稿，自动保留已留用节点）」
 * - 能力推导（Duck-Typing）：
 *   1) 任意分组（含配对侧）存在 >= 2 个视频 → 自动出现「同步重播」
 *   2) 任意分组携带 agentMeta.pairedNodeIds → 自动出现「互换」且双击平滑同屏适配双侧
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
    closeDraftGroup,
    swapCompareBranch,
    triggerGroupSyncPlay,
  } = useCanvasGraphStore()

  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [labelDraft, setLabelDraft] = useState('')

  return (
    <>
      {groups.map((g) => {
        const box = computeGroupFrameRect(g.nodeIds, nodes, expandedIds)
        if (!box) return null
        const collapsed = Boolean(collapsedGroups[g.id])
        const isDraft = Boolean(g.draft)
        const isPaired = hasGroupPairRelation(g)
        const canSyncPlay = getGroupPlayableVideoIds(g, nodes).length >= 2
        const isPulsing = framedPulse?.kind === 'group' && framedPulse.ids.includes(g.id)

        if (collapsed) {
          return (
            <div
              key={g.id}
              className={`fc-group-collapsed ${isDraft ? 'is-draft' : ''}`}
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
              title="点击展开并适配该分组"
            >
              <strong>{g.label}</strong>
              {isDraft && <span className="fc-draft-tag">草稿</span>}
              <span className="fc-group-count">{box.count} 节点</span>
            </div>
          )
        }

        const displayTitle = isPaired && g.agentMeta?.swapped ? `${g.label}（已互换）` : g.label

        return (
          <div
            key={g.id}
            className={`fc-group-frame ${isDraft ? 'is-draft' : ''} ${isPaired ? 'is-paired' : ''} ${
              isPulsing ? 'is-framed-pulse' : ''
            }`}
            style={{
              transform: `translate3d(${box.x}px, ${box.y}px, 0)`,
              width: box.w,
              height: box.h,
            }}
          >
            <div
              className="fc-group-bar"
              title={
                isPaired
                  ? '拖拽移动整组 · 双击平滑同屏适配双侧对照'
                  : '拖拽移动整组 · 双击平滑适配该分组'
              }
              onMouseDown={(e) => {
                if ((e.target as HTMLElement).closest('button, input')) return
                e.stopPropagation()
                onStartDragGroup(g.id, g.nodeIds, e)
              }}
              onDoubleClick={(e) => {
                if ((e.target as HTMLElement).closest('button, input')) return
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
                <span className="fc-group-title">{displayTitle}</span>
              )}

              {isDraft && <span className="fc-draft-tag">草稿</span>}
              <span className="fc-group-count">{box.count}</span>

              <button
                type="button"
                className="fc-group-act is-icon"
                title="重命名分组"
                aria-label="重命名分组"
                onClick={(e) => {
                  e.stopPropagation()
                  setLabelDraft(g.label)
                  setEditingGroupId(g.id)
                }}
              >
                <Pencil size={10} />
              </button>

              {canSyncPlay && (
                <button
                  type="button"
                  className="fc-group-act"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  title="同步从头播放组内视频"
                  onClick={(e) => {
                    e.stopPropagation()
                    triggerGroupSyncPlay(g.id)
                  }}
                >
                  <Play size={10} />
                  <span>同步重播</span>
                </button>
              )}

              {isPaired && (
                <button
                  type="button"
                  className="fc-group-act"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  title="与配对工作节点互换产物"
                  onClick={(e) => {
                    e.stopPropagation()
                    swapCompareBranch(g.id)
                  }}
                >
                  <ArrowLeftRight size={10} />
                  <span>互换</span>
                </button>
              )}

              <button
                type="button"
                className="fc-group-act"
                onClick={(e) => {
                  e.stopPropagation()
                  toggleGroupCollapse(g.id)
                }}
              >
                折叠
              </button>

              {isDraft ? (
                <button
                  type="button"
                  className="fc-group-act is-icon"
                  title="清场草稿分组（自动保留已留用节点，免确认）"
                  aria-label="清场草稿分组"
                  onClick={(e) => {
                    e.stopPropagation()
                    closeDraftGroup(g.id)
                  }}
                >
                  <X size={11} />
                </button>
              ) : (
                <button
                  type="button"
                  className="fc-group-act"
                  title="解散分组（保留节点）"
                  onClick={(e) => {
                    e.stopPropagation()
                    ungroup(g.id)
                  }}
                >
                  解散
                </button>
              )}
            </div>
          </div>
        )
      })}
    </>
  )
}
