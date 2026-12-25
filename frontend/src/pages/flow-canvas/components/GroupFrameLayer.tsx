import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { AnimatePresence, motion } from 'motion/react'
import { MoreHorizontal } from 'lucide-react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import type { GroupHeaderStyle, GroupSurfaceTone } from '../types'
import { computeBoardAutoDivider, computeGroupFrameRect } from '../utils/worldGeometry'

interface Props {
  onStartDragGroup: (groupId: string, nodeIds: string[], e: React.MouseEvent) => void
  detachingNodeIds?: string[]
  detachingGhostRects?: Record<string, { x: number; y: number; w: number; h: number }>
  dropTargetGroupId?: string | null
}

const SURFACE_SWATCHES: Array<{ id: GroupSurfaceTone; color: string; title: string }> = [
  { id: 'elevated', color: '#1b1b20', title: '暗房黑板' },
  { id: 'warm', color: '#453b31', title: '暖银微光' },
  { id: 'cool', color: '#2b3948', title: '冷蓝暗房' },
  { id: 'done', color: '#294034', title: '定稿深绿' },
  { id: 'outline', color: 'transparent', title: '极简虚框' },
]

const HEADER_STYLES: Array<{ id: GroupHeaderStyle; label: string; title: string }> = [
  { id: 'inline_divider', label: '— 居中 —', title: '细分割线标头' },
  { id: 'bold_rule', label: '━ 展板头', title: 'Luma 内置纯白横线展板头' },
  { id: 'minimal', label: '角标', title: '极简左上角标' },
]

/**
 * 暗房平面展板容器层（升级自自由分组）：
 * - 默认柔和提亮一档的暗灰圆角展板（surface: elevated），用微色温拉出注意分配重心
 * - 支持三种克制标头排版：居中细分割线（─── Examples ───）/ 瑞士纯白粗线章节头 / 极简角标
 * - 常态零按钮干扰，悬停淡现「···」展开语义色点、标头风格与容器操作
 */
function GroupFrameLayer({
  onStartDragGroup,
  detachingNodeIds,
  detachingGhostRects,
  dropTargetGroupId,
}: Props) {
  const {
    nodes,
    groups,
    annotations,
    expandedIds,
    collapsedGroups,
    framedPulse,
    setSelectedIds,
    requestCamera,
    renameGroup,
    updateGroupStyle,
    toggleGroupCollapse,
    ungroup,
  } = useCanvasGraphStore(
    useShallow((s) => ({
      nodes: s.nodes,
      groups: s.groups,
      annotations: s.annotations,
      expandedIds: s.expandedIds,
      collapsedGroups: s.collapsedGroups,
      framedPulse: s.framedPulse?.kind === 'group' ? s.framedPulse : null,
      setSelectedIds: s.setSelectedIds,
      requestCamera: s.requestCamera,
      renameGroup: s.renameGroup,
      updateGroupStyle: s.updateGroupStyle,
      toggleGroupCollapse: s.toggleGroupCollapse,
      ungroup: s.ungroup,
    })),
  )

  const sendNodesToTimeline = useCanvasUiStore((s) => s.sendNodesToTimeline)
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [labelDraft, setLabelDraft] = useState('')
  const [menuGroupId, setMenuGroupId] = useState<string | null>(null)
  const [, setMeasureTick] = useState(0)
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
    (groupId: string, nodeIds: string[], e: React.MouseEvent) => {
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
      onStartDragGroup(groupId, nodeIds, e)
    },
    [onStartDragGroup],
  )

  const groupedMemberIds = useMemo(() => {
    const ids = new Set<string>()
    for (const g of groups) {
      if (collapsedGroups[g.id]) continue
      for (const id of g.nodeIds) ids.add(id)
    }
    return Array.from(ids)
  }, [groups, collapsedGroups])

  const layoutKey = useMemo(() => {
    const nodeById = new Map(nodes.map((n) => [n.id, n]))
    return groupedMemberIds
      .map((id) => {
        const n = nodeById.get(id)
        if (!n) return id
        return `${id}:${n.w || ''}:${n.h || ''}:${n.params?.ratio || ''}:${n.caption ? 1 : 0}:${n.content?.length || 0}:${n.outputUrl ? 1 : 0}`
      })
      .join('|')
  }, [groupedMemberIds, nodes])

  // 初帧提交后立即补测：GroupFrameLayer 在 JSX 中先于节点渲染，DOM 挂载后刷新一次即可消除 7/10 初帧穿框
  useLayoutEffect(() => {
    if (groupedMemberIds.length > 0) scheduleRemeasure()
  }, [layoutKey, expandedIds, groupedMemberIds.length, scheduleRemeasure])

  // 轻量 ResizeObserver：监听组内节点 DOM 与展开侧栏的真实尺寸变化（如图片加载、Markdown 表格换行、注脚增删）
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || groupedMemberIds.length === 0) return
    const ro = new ResizeObserver(() => scheduleRemeasure())
    const observed = new Set<Element>()
    const observeMembers = () => {
      for (const id of groupedMemberIds) {
        const el = document.getElementById(`fcnode_${id}`)
        if (!el) continue
        if (!observed.has(el)) {
          ro.observe(el)
          observed.add(el)
        }
        const drawer = el.querySelector<HTMLElement>('.fc-params-drawer')
        if (drawer && !observed.has(drawer)) {
          ro.observe(drawer)
          observed.add(drawer)
        }
      }
    }
    observeMembers()
    const bindRaf = window.requestAnimationFrame(() => {
      observeMembers()
      scheduleRemeasure()
    })
    return () => {
      window.cancelAnimationFrame(bindRaf)
      ro.disconnect()
    }
  }, [groupedMemberIds, expandedIds, scheduleRemeasure])

  useEffect(() => {
    if (!menuGroupId) return
    const close = () => setMenuGroupId(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menuGroupId])

  const detachingSet = useMemo(
    () => (detachingNodeIds?.length ? new Set(detachingNodeIds) : null),
    [detachingNodeIds],
  )

  return (
    <>
      {groups.map((g) => {
        const collapsed = Boolean(collapsedGroups[g.id])
        const activeIds = !collapsed && detachingSet ? g.nodeIds.filter((id) => !detachingSet.has(id)) : g.nodeIds
        const isDetachingAll = Boolean(!collapsed && detachingSet && g.nodeIds.length > 0 && activeIds.length === 0)
        const surface: GroupSurfaceTone = g.surface || 'elevated'
        const headerStyle: GroupHeaderStyle = g.headerStyle || 'inline_divider'
        const subtitle = (g as typeof g & { subtitle?: string }).subtitle?.trim() || ''
        const groupMeta = { headerStyle, subtitle: subtitle || undefined }
        const ghost = isDetachingAll ? detachingGhostRects?.[g.id] : undefined
        const box = ghost
          ? { ...ghost, count: 0 }
          : computeGroupFrameRect(
              isDetachingAll ? g.nodeIds : activeIds,
              nodes,
              expandedIds,
              annotations,
              g.id,
              groupMeta,
            )
        if (!box) return null
        const isPulsing = framedPulse?.kind === 'group' && framedPulse.ids.includes(g.id)
        const isDropTarget = !collapsed && dropTargetGroupId === g.id

        if (collapsed) {
          return (
            <div
              key={g.id}
              id={`fcgrp_col_${g.id}`}
              className={`fc-group-collapsed is-surface-${surface}`}
              style={{ transform: `translate3d(${box.x}px, ${box.y}px, 0)` }}
              onMouseDown={(e) => handleCollapsedPillMouseDown(g.id, g.nodeIds, e)}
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

        const rawAutoDivider = !isDetachingAll
          ? computeBoardAutoDivider(activeIds, nodes, expandedIds)
          : null
        const hasLegacyStaticDivider = Boolean(
          rawAutoDivider &&
            annotations.some(
              (a) =>
                a.groupId === g.id &&
                a.kind === 'divider' &&
                a.orientation !== 'vertical' &&
                Math.abs(a.y + 12 - rawAutoDivider.ruleY) < 48,
            ),
        )
        const autoDivider = hasLegacyStaticDivider ? null : rawAutoDivider

        const renderMenu = () => {
          const groupVisuals = nodes.filter(
            (n) =>
              g.nodeIds.includes(n.id) &&
              (n.kind === 'VIDEO' || n.kind === 'IMAGE' || n.kind === 'AUDIO') &&
              Boolean(n.outputUrl),
          )
          return (
            <div className="fc-group-pop-wrap fc-group-hover-only" onMouseDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="fc-group-act is-icon"
                aria-label="展板菜单"
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuGroupId(menuGroupId === g.id ? null : g.id)
                }}
              >
                <MoreHorizontal size={12} />
              </button>

              <AnimatePresence>
                {menuGroupId === g.id && (
                  <motion.div
                    className="fc-group-pop"
                    initial={{ opacity: 0, y: -4, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                    transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="fc-group-swatch-row" aria-label="展板底色">
                      {SURFACE_SWATCHES.map((sw) => (
                        <button
                          key={sw.id}
                          type="button"
                          className={`fc-group-swatch ${sw.id === 'outline' ? 'is-outline' : ''} ${surface === sw.id ? 'is-on' : ''}`}
                          style={sw.id !== 'outline' ? { backgroundColor: sw.color } : undefined}
                          title={sw.title}
                          onClick={() => updateGroupStyle(g.id, { surface: sw.id })}
                        />
                      ))}
                    </div>
                    <div className="fc-group-style-row" aria-label="标头样式">
                      {HEADER_STYLES.map((hs) => (
                        <button
                          key={hs.id}
                          type="button"
                          className={`fc-group-style-pill ${headerStyle === hs.id ? 'is-on' : ''}`}
                          title={hs.title}
                          onClick={() => updateGroupStyle(g.id, { headerStyle: hs.id })}
                        >
                          {hs.label}
                        </button>
                      ))}
                    </div>
                    <div className="fc-group-pop-sep" />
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
                    {groupVisuals.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuGroupId(null)
                          sendNodesToTimeline(groupVisuals.map((v) => v.id))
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
                )}
              </AnimatePresence>
            </div>
          )
        }

        const handleBarMouseDown = (e: React.MouseEvent) => {
          if ((e.target as HTMLElement).closest('button, input, .fc-group-pop')) return
          e.stopPropagation()
          onStartDragGroup(g.id, g.nodeIds, e)
        }

        const handleBarDoubleClick = (e: React.MouseEvent) => {
          if ((e.target as HTMLElement).closest('button, input, .fc-group-pop')) return
          e.stopPropagation()
          setSelectedIds(g.nodeIds)
          requestCamera({ kind: 'focus_group', groupId: g.id, toggleReturn: true })
        }

        const renderTitleNode = () =>
          editingGroupId === g.id ? (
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
          )

        return (
          <div
            key={g.id}
            className={`fc-group-frame is-surface-${surface} is-hdr-${headerStyle} ${isPulsing ? 'is-framed-pulse' : ''} ${
              isDropTarget ? 'is-drop-target' : ''
            } ${isDetachingAll ? 'is-detaching-all' : ''} ${
              menuGroupId === g.id ? 'is-menu-open' : ''
            }`}
            style={{
              transform: `translate3d(${box.x}px, ${box.y}px, 0)`,
              width: box.w,
              height: box.h,
            }}
          >
            {headerStyle === 'inline_divider' ? (
              <div
                className={`fc-group-bar is-inline-divider ${menuGroupId === g.id ? 'is-menu-open' : ''}`}
                onMouseDown={handleBarMouseDown}
                onDoubleClick={handleBarDoubleClick}
              >
                <span className="fc-group-rule" aria-hidden="true" />
                <div className="fc-group-divider-center">
                  {renderTitleNode()}
                  {renderMenu()}
                </div>
                <span className="fc-group-rule" aria-hidden="true" />
              </div>
            ) : headerStyle === 'bold_rule' ? (
              <div
                className={`fc-group-bar is-bold-rule ${subtitle ? 'has-subtitle' : ''} ${
                  menuGroupId === g.id ? 'is-menu-open' : ''
                }`}
                onMouseDown={handleBarMouseDown}
                onDoubleClick={handleBarDoubleClick}
              >
                <div className="fc-group-masthead-top">
                  <div className="fc-group-masthead-copy">
                    {renderTitleNode()}
                    {subtitle && <p className="fc-group-subtitle">{subtitle}</p>}
                  </div>
                  {renderMenu()}
                </div>
                <div className="fc-group-bold-line" aria-hidden="true" />
              </div>
            ) : (
              <div
                className={`fc-group-bar ${menuGroupId === g.id ? 'is-menu-open' : ''}`}
                onMouseDown={handleBarMouseDown}
                onDoubleClick={handleBarDoubleClick}
              >
                {renderTitleNode()}
                <span className="fc-group-count tabular">{box.count}</span>
                {renderMenu()}
              </div>
            )}

            {autoDivider && (
              <div
                className="fc-group-auto-divider"
                style={{
                  top: autoDivider.ruleY - box.y,
                  left: autoDivider.left - box.x,
                  width: autoDivider.width,
                }}
                aria-hidden="true"
              >
                <div className="fc-group-auto-rule" />
                <div className="fc-group-auto-heading">
                  <span className="fc-group-auto-emoji">{autoDivider.emoji}</span>
                  <span>{autoDivider.label}</span>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}

export default memo(GroupFrameLayer)
