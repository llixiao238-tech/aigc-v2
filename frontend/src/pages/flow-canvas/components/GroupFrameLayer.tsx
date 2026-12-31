import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import type { GroupSurfaceTone } from '../types'
import { computeGroupFrameRect, getGroupMemberIds } from '../utils/worldGeometry'

interface Props {
  onStartDragGroup: (groupId: string, memberIds: string[], e: React.MouseEvent) => void
  onGroupContextMenu?: (groupId: string, e: React.MouseEvent) => void
  /** 起拖组内单个节点/标注时冻结所有分组框的世界矩形：严禁底框随被拖子卡平移或变形 */
  frozenGroupRects?: Record<string, { x: number; y: number; w: number; h: number; count: number }> | null
  /** 当前已越过冻结边界 >28px、松手即将脱离的成员 ID 列表 */
  detachingNodeIds?: string[]
  /** 正在拖入并高亮吸附的目标分组 ID */
  dropTargetGroupId?: string | null
}

export const GROUP_SURFACE_SWATCHES: Array<{ id: GroupSurfaceTone; color: string; title: string }> = [
  { id: 'elevated', color: '#27272e', title: '暗房石板' },
  { id: 'slate', color: '#475569', title: '银灰工业' },
  { id: 'cool', color: '#3b6691', title: '冰青冷调' },
  { id: 'indigo', color: '#434c91', title: '靛夜胶片' },
  { id: 'violet', color: '#6b4d8e', title: '暮紫灰韵' },
  { id: 'rose', color: '#8f4f6b', title: '绯影玫瑰' },
  { id: 'crimson', color: '#8c4444', title: '暗红底片' },
  { id: 'warm', color: '#7d6247', title: '暖银微光' },
  { id: 'amber', color: '#946d34', title: '鎏金茶暖' },
  { id: 'teal', color: '#336e73', title: '松石青橙' },
  { id: 'done', color: '#3d7053', title: '苔藓定稿' },
  { id: 'outline', color: 'transparent', title: '极简虚框' },
]

/**
 * 纯空间托盘单层分组层（零噪无胶囊）：
 * - 移除左上角常驻胶囊，分组名称、底色、重命名、折叠、送剪辑台与解散统一收口至右键菜单
 * - 起拖组内单个成员时完全冻结底框世界矩形，松手后再收束或脱离
 * - 面板展开/收起零碰撞面积，分组框永不变形
 */
function GroupFrameLayer({
  onStartDragGroup,
  onGroupContextMenu,
  frozenGroupRects,
  detachingNodeIds,
  dropTargetGroupId,
}: Props) {
  const {
    groups,
    collapsedGroups,
    framedPulse,
    memberGeoKey,
    memberLayoutKey,
    requestCamera,
    toggleGroupCollapse,
  } = useCanvasGraphStore(
    useShallow((s) => {
      let nextGeoKey = ''
      let nextLayoutKey = ''
      if (s.groups.length > 0) {
        const allMemberIds = new Set<string>()
        const uncollapsedMemberIds = new Set<string>()
        for (let i = 0; i < s.groups.length; i++) {
          const g = s.groups[i]
          const isCol = Boolean(s.collapsedGroups[g.id])
          const mIds = getGroupMemberIds(g)
          for (let j = 0; j < mIds.length; j++) {
            const id = mIds[j]
            allMemberIds.add(id)
            if (!isCol) uncollapsedMemberIds.add(id)
          }
        }
        if (allMemberIds.size > 0) {
          const expSet = s.expandedIds.length > 0 ? new Set(s.expandedIds) : null
          const geoParts: string[] = []
          const layoutParts: string[] = []
          for (let i = 0; i < s.nodes.length; i++) {
            const n = s.nodes[i]
            if (!allMemberIds.has(n.id)) continue
            const isExp = expSet?.has(n.id) ? 1 : 0
            const base = `n:${n.id}:${n.w || ''}:${n.h || ''}:${n.params?.ratio || ''}:${n.caption ? 1 : 0}:${n.content?.length || 0}:${n.outputUrl ? 1 : 0}:${isExp}`
            geoParts.push(`${base}:${n.x}:${n.y}`)
            if (uncollapsedMemberIds.has(n.id)) layoutParts.push(base)
          }
          for (let i = 0; i < s.annotations.length; i++) {
            const a = s.annotations[i]
            if (!allMemberIds.has(a.id)) continue
            const base = `a:${a.id}:${a.w || ''}:${a.h || ''}:${a.text?.length || 0}:${a.size || ''}:${a.label?.length || 0}:${a.orientation || ''}`
            geoParts.push(`${base}:${a.x}:${a.y}`)
            if (uncollapsedMemberIds.has(a.id)) layoutParts.push(base)
          }
          nextGeoKey = geoParts.join('|')
          nextLayoutKey = layoutParts.join('|')
        }
      }
      return {
        groups: s.groups,
        collapsedGroups: s.collapsedGroups,
        framedPulse: s.framedPulse?.kind === 'group' ? s.framedPulse : null,
        memberGeoKey: nextGeoKey,
        memberLayoutKey: nextLayoutKey,
        requestCamera: s.requestCamera,
        toggleGroupCollapse: s.toggleGroupCollapse,
      }
    }),
  )

  const [measureTick, setMeasureTick] = useState(0)
  const measureRafRef = useRef(0)
  const collapsedDragRef = useRef<{ groupId: string; startX: number; startY: number; dragged: boolean } | null>(null)
  const collapsedDragCleanupRef = useRef<(() => void) | null>(null)

  const scheduleRemeasure = useCallback(() => {
    if (measureRafRef.current) return
    measureRafRef.current = window.requestAnimationFrame(() => {
      measureRafRef.current = 0
      setMeasureTick((t) => t + 1)
    })
  }, [])

  useEffect(() => {
    return () => {
      if (measureRafRef.current) {
        window.cancelAnimationFrame(measureRafRef.current)
        measureRafRef.current = 0
      }
      collapsedDragCleanupRef.current?.()
      collapsedDragCleanupRef.current = null
    }
  }, [])

  const handleCollapsedPillMouseDown = useCallback(
    (groupId: string, memberIds: string[], e: React.MouseEvent) => {
      if (e.button !== 0) return
      e.stopPropagation()
      e.preventDefault()
      collapsedDragCleanupRef.current?.()
      const state = { groupId, startX: e.clientX, startY: e.clientY, dragged: false }
      collapsedDragRef.current = state
      const onMove = (ev: MouseEvent) => {
        if (!state.dragged && Math.hypot(ev.clientX - state.startX, ev.clientY - state.startY) > 4) {
          state.dragged = true
        }
      }
      const cleanup = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', cleanup)
        window.removeEventListener('blur', cleanup)
        if (collapsedDragCleanupRef.current === cleanup) {
          collapsedDragCleanupRef.current = null
        }
      }
      collapsedDragCleanupRef.current = cleanup
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', cleanup)
      window.addEventListener('blur', cleanup)
      onStartDragGroup(groupId, memberIds, e)
    },
    [onStartDragGroup],
  )

  const groupedMemberIds = useMemo(() => {
    const ids = new Set<string>()
    for (const g of groups) {
      if (collapsedGroups[g.id]) continue
      for (const id of getGroupMemberIds(g)) ids.add(id)
    }
    return Array.from(ids)
  }, [groups, collapsedGroups])

  useLayoutEffect(() => {
    if (groupedMemberIds.length > 0 && !frozenGroupRects) scheduleRemeasure()
  }, [memberLayoutKey, groupedMemberIds.length, frozenGroupRects, scheduleRemeasure])

  // 仅监听成员本体 DOM（绝不监听屏幕空间展开面板浮层！）
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || groupedMemberIds.length === 0) return
    const ro = new ResizeObserver(() => {
      if (!frozenGroupRects) scheduleRemeasure()
    })
    const observed = new Set<Element>()
    const observeMembers = () => {
      for (const id of groupedMemberIds) {
        const el = document.getElementById(`fcnode_${id}`) || document.getElementById(`fcann_${id}`)
        if (el && !observed.has(el)) {
          ro.observe(el)
          observed.add(el)
        }
      }
    }
    observeMembers()
    const bindRaf = window.requestAnimationFrame(() => {
      observeMembers()
      if (!frozenGroupRects) scheduleRemeasure()
    })
    return () => {
      window.cancelAnimationFrame(bindRaf)
      ro.disconnect()
    }
  }, [groupedMemberIds, frozenGroupRects, scheduleRemeasure])

  const detachingSet = useMemo(
    () => (detachingNodeIds?.length ? new Set(detachingNodeIds) : null),
    [detachingNodeIds],
  )

  const groupFrames = useMemo(() => {
    if (groups.length === 0) return []
    const st = useCanvasGraphStore.getState()
    return groups
      .map((g) => {
        const memberIds = getGroupMemberIds(g)
        const collapsed = Boolean(collapsedGroups[g.id])
        const frozen = !collapsed ? frozenGroupRects?.[g.id] : undefined
        const box = frozen
          ? frozen
          : computeGroupFrameRect(memberIds, st.nodes, st.expandedIds, st.annotations)
        return box ? { g, memberIds, collapsed, box } : null
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
  }, [groups, collapsedGroups, memberGeoKey, frozenGroupRects, measureTick])

  return (
    <>
      {groupFrames.map(({ g, memberIds, collapsed, box }) => {
        const surface: GroupSurfaceTone = g.surface || 'elevated'

        const hasDetachingMember = Boolean(
          !collapsed && detachingSet && memberIds.some((id) => detachingSet.has(id)),
        )
        const isDetachingAll = Boolean(
          !collapsed && detachingSet && memberIds.length > 0 && memberIds.every((id) => detachingSet.has(id)),
        )
        const isPulsing = framedPulse?.kind === 'group' && framedPulse.ids.includes(g.id)
        const isDropTarget = !collapsed && dropTargetGroupId === g.id

        if (collapsed) {
          return (
            <div
              key={g.id}
              id={`fcgrp_col_${g.id}`}
              className={`fc-group-collapsed is-surface-${surface}`}
              style={{ transform: `translate3d(${box.x}px, ${box.y}px, 0)` }}
              onMouseDown={(e) => handleCollapsedPillMouseDown(g.id, memberIds, e)}
              onContextMenu={(e) => {
                if (!onGroupContextMenu) return
                e.preventDefault()
                e.stopPropagation()
                onGroupContextMenu(g.id, e)
              }}
              onClick={(e) => {
                e.stopPropagation()
                const dragState = collapsedDragRef.current
                collapsedDragRef.current = null
                if (dragState && dragState.groupId === g.id && dragState.dragged) return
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
            id={`fcgrp_${g.id}`}
            className={`fc-group-frame is-surface-${surface} ${isPulsing ? 'is-framed-pulse' : ''} ${
              isDropTarget ? 'is-drop-target' : ''
            } ${hasDetachingMember ? 'is-detach-hint' : ''} ${isDetachingAll ? 'is-detaching-all' : ''}`}
            style={{
              transform: `translate3d(${box.x}px, ${box.y}px, 0)`,
              width: box.w,
              height: box.h,
            }}
          />
        )
      })}
    </>
  )
}

export default memo(GroupFrameLayer)
