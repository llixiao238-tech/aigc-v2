import { memo, useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Trash2 } from 'lucide-react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import type { AnnotationTextSize, AnnotationTone, FlowCanvasAnnotation } from '../types'
import { computeGroupFrameRect, getGroupMemberIds, measureAnnotationWorldBox } from '../utils/worldGeometry'
import { computeInlineAddedSpans } from '../utils/inlineTextDiff'

const TONE_SWATCHES: Array<{ id: AnnotationTone; color: string; title: string }> = [
  { id: 'primary', color: '#ffffff', title: '纯白' },
  { id: 'subtle', color: '#9ca3af', title: '柔雾灰' },
  { id: 'warm', color: '#e5cda8', title: '暖银白' },
  { id: 'cool', color: '#b8d7f5', title: '冷冰蓝' },
  { id: 'done', color: '#b4e6c6', title: '定稿青' },
]

const TEXT_SIZES: Array<{ id: AnnotationTextSize; label: string }> = [
  { id: 'caption', label: 'S' },
  { id: 'body', label: 'M' },
  { id: 'title', label: 'L' },
  { id: 'display', label: 'XL' },
]

const DIVIDER_WEIGHTS: Array<1 | 2 | 3> = [1, 2, 3]
const ANN_DETACH_THRESHOLD = 28

/** 轻量渲染自由文本中的 **加粗** 强调片段，并在近期修改态下精准微亮新增/改写词句 */
function renderAnnotationRichText(raw: string, prevText?: string) {
  const renderBold = (text: string, keyPrefix: string) => {
    if (!text.includes('**')) return text
    const parts = text.split(/(\*\*[^*\n]+\*\*)/g)
    return parts.map((part, idx) => {
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
        return <strong key={`${keyPrefix}_b_${idx}`}>{part.slice(2, -2)}</strong>
      }
      return part
    })
  }
  if (prevText != null && prevText !== raw) {
    const cleanPrev = prevText.replace(/\*\*/g, '')
    const cleanNext = raw.replace(/\*\*/g, '')
    const spans = computeInlineAddedSpans(cleanPrev, cleanNext)
    if (spans.some((s) => s.added)) {
      return spans.map((seg, i) =>
        seg.added ? (
          <mark key={i} className="fc-edit-hl">
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )
    }
  }
  return renderBold(raw, 'r')
}

/**
 * 画布独立平面标注层（无框文本标题/注脚 + 独立分割/引导线）：
 * - 细粒度 useShallow 订阅，不监听 cam，平移缩放期间零重渲染
 * - 支持拖拽移位（带 groupId 拖出展板 >28px 自动解绑 groupId）、两端伸缩（>2px 才入 Undo）、双击原地改字（Esc 取消不保存）
 * - 完整绑定 window.blur 与组件卸载清理，防止切窗粘连
 */
function CanvasAnnotationLayer() {
  const {
    annotations,
    groups,
    collapsedGroups,
    selectedIds,
    selectedAnnotationId,
    setSelectedIds,
    toggleSelectId,
    setSelectedAnnotationId,
    updateAnnotation,
    deleteAnnotation,
    removeNodeFromGroup,
    moveNodeToGroup,
    pushUndo,
    persistGraph,
  } = useCanvasGraphStore(
    useShallow((s) => ({
      annotations: s.annotations,
      groups: s.groups,
      collapsedGroups: s.collapsedGroups,
      selectedIds: s.selectedIds,
      selectedAnnotationId: s.selectedAnnotationId,
      setSelectedIds: s.setSelectedIds,
      toggleSelectId: s.toggleSelectId,
      setSelectedAnnotationId: s.setSelectedAnnotationId,
      updateAnnotation: s.updateAnnotation,
      deleteAnnotation: s.deleteAnnotation,
      removeNodeFromGroup: s.removeNodeFromGroup,
      moveNodeToGroup: s.moveNodeToGroup,
      pushUndo: s.pushUndo,
      persistGraph: s.persistGraph,
    })),
  )

  const recentAnnEdits = useCanvasFlowStore((s) => s.recentAnnEdits)
  const clearAnnotationEdit = useCanvasFlowStore((s) => s.clearAnnotationEdit)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const editCancelledRef = useRef(false)
  const editSettledRef = useRef(false)
  const activePointerCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      activePointerCleanupRef.current?.()
      activePointerCleanupRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!selectedAnnotationId) return
    const onKey = (e: KeyboardEvent) => {
      if (editingId) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteAnnotation(selectedAnnotationId)
      } else if (e.key === 'Escape') {
        setSelectedAnnotationId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedAnnotationId, editingId, deleteAnnotation, setSelectedAnnotationId])

  const beginEdit = (ann: FlowCanvasAnnotation) => {
    clearAnnotationEdit(ann.id)
    editCancelledRef.current = false
    editSettledRef.current = false
    setEditDraft(ann.kind === 'divider' ? ann.label || '' : ann.text || '')
    setEditingId(ann.id)
  }

  const commitEdit = (ann: FlowCanvasAnnotation) => {
    if (editingId !== ann.id || editSettledRef.current) return
    editSettledRef.current = true
    const cancelled = editCancelledRef.current
    editCancelledRef.current = false
    setEditingId(null)
    if (cancelled) return
    const origVal = ann.kind === 'divider' ? ann.label || '' : ann.text || ''
    if (editDraft === origVal) return
    if (ann.kind === 'divider') {
      updateAnnotation(ann.id, { label: editDraft })
    } else {
      updateAnnotation(ann.id, { text: editDraft })
    }
  }

  const cancelEdit = () => {
    editCancelledRef.current = true
    editSettledRef.current = true
    setEditingId(null)
  }

  const startDrag = (ann: FlowCanvasAnnotation, e: React.MouseEvent) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('button, input, textarea, .fc-ann-toolbar, .fc-ann-handle')) return
    e.stopPropagation()
    e.preventDefault()
    activePointerCleanupRef.current?.()
    activePointerCleanupRef.current = null
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      toggleSelectId(ann.id)
      setSelectedAnnotationId(null)
    } else {
      setSelectedAnnotationId(ann.id)
      setSelectedIds([ann.id])
    }

    const stStart = useCanvasGraphStore.getState()
    const ownerGroup = stStart.groups.find((g) => getGroupMemberIds(g).includes(ann.id))
    const ownerRect = ownerGroup
      ? computeGroupFrameRect(
          getGroupMemberIds(ownerGroup),
          stStart.nodes,
          stStart.expandedIds,
          stStart.annotations,
        )
      : null
    const allGroupRects = stStart.groups
      .filter((g) => !stStart.collapsedGroups[g.id])
      .map((g) => ({
        id: g.id,
        rect: computeGroupFrameRect(getGroupMemberIds(g), stStart.nodes, stStart.expandedIds, stStart.annotations),
      }))
      .filter((x): x is { id: string; rect: NonNullable<typeof x.rect> } => Boolean(x.rect))

    const startX = e.clientX
    const startY = e.clientY
    const origX = ann.x
    const origY = ann.y
    let latestX = origX
    let latestY = origY
    let moved = false
    let finished = false

    const onMove = (ev: MouseEvent) => {
      if (finished) return
      const scale = Math.max(0.15, useCanvasGraphStore.getState().cam.scale || 1)
      const dx = (ev.clientX - startX) / scale
      const dy = (ev.clientY - startY) / scale
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 3) return
      if (!moved) {
        moved = true
        pushUndo()
      }
      latestX = Math.round(origX + dx)
      latestY = Math.round(origY + dy)
      updateAnnotation(ann.id, { x: latestX, y: latestY }, { skipUndo: true, skipPersist: true })
    }

    const detachListeners = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
    }

    const onUp = () => {
      if (finished) return
      finished = true
      detachListeners()
      if (activePointerCleanupRef.current === abortCleanup) {
        activePointerCleanupRef.current = null
      }
      if (!moved) return
      const aBox = measureAnnotationWorldBox({ ...ann, x: latestX, y: latestY }, false)
      const cx = (aBox.minX + aBox.maxX) / 2
      const cy = (aBox.minY + aBox.maxY) / 2
      // 检查是否拖出原属单层分组 >28px，或拖入另一分组
      if (ownerGroup && ownerRect) {
        const insideOwner =
          cx >= ownerRect.x &&
          cx <= ownerRect.x + ownerRect.w &&
          cy >= ownerRect.y &&
          cy <= ownerRect.y + ownerRect.h
        if (!insideOwner) {
          const hitOther = allGroupRects.find(
            (x) =>
              x.id !== ownerGroup.id &&
              cx >= x.rect.x &&
              cx <= x.rect.x + x.rect.w &&
              cy >= x.rect.y &&
              cy <= x.rect.y + x.rect.h,
          )
          if (hitOther) {
            moveNodeToGroup(ann.id, hitOther.id, { skipUndo: true })
          } else {
            const outsideOwner =
              cx < ownerRect.x - ANN_DETACH_THRESHOLD ||
              cx > ownerRect.x + ownerRect.w + ANN_DETACH_THRESHOLD ||
              cy < ownerRect.y - ANN_DETACH_THRESHOLD ||
              cy > ownerRect.y + ownerRect.h + ANN_DETACH_THRESHOLD
            if (outsideOwner) {
              removeNodeFromGroup(ann.id, ownerGroup.id, { skipUndo: true })
            }
          }
        }
      } else if (!ownerGroup) {
        const hitTarget = allGroupRects.find(
          (x) =>
            cx >= x.rect.x &&
            cx <= x.rect.x + x.rect.w &&
            cy >= x.rect.y &&
            cy <= x.rect.y + x.rect.h,
        )
        if (hitTarget) moveNodeToGroup(ann.id, hitTarget.id, { skipUndo: true })
      }
      void persistGraph()
    }

    const abortCleanup = () => {
      if (finished) return
      finished = true
      detachListeners()
    }

    activePointerCleanupRef.current = abortCleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  const startResize = (ann: FlowCanvasAnnotation, side: 'start' | 'end', e: React.MouseEvent) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    activePointerCleanupRef.current?.()
    activePointerCleanupRef.current = null

    const startX = e.clientX
    const startY = e.clientY
    const origX = ann.x
    const origY = ann.y
    const origW = ann.w || 360
    const origH = ann.h || 240
    const isVert = ann.kind === 'divider' && ann.orientation === 'vertical'
    let moved = false
    let finished = false

    const onMove = (ev: MouseEvent) => {
      if (finished) return
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) <= 2) return
      if (!moved) {
        moved = true
        pushUndo()
      }
      const scale = Math.max(0.15, useCanvasGraphStore.getState().cam.scale || 1)
      if (isVert) {
        const dy = (ev.clientY - startY) / scale
        if (side === 'end') {
          updateAnnotation(ann.id, { h: Math.max(60, Math.round(origH + dy)) }, { skipUndo: true, skipPersist: true })
        } else {
          const nextH = Math.max(60, Math.round(origH - dy))
          updateAnnotation(
            ann.id,
            { y: Math.round(origY + (origH - nextH)), h: nextH },
            { skipUndo: true, skipPersist: true },
          )
        }
      } else {
        const dx = (ev.clientX - startX) / scale
        if (side === 'end') {
          updateAnnotation(ann.id, { w: Math.max(80, Math.round(origW + dx)) }, { skipUndo: true, skipPersist: true })
        } else {
          const nextW = Math.max(80, Math.round(origW - dx))
          updateAnnotation(
            ann.id,
            { x: Math.round(origX + (origW - nextW)), w: nextW },
            { skipUndo: true, skipPersist: true },
          )
        }
      }
    }

    const detachListeners = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
    }

    const onUp = () => {
      if (finished) return
      finished = true
      detachListeners()
      if (activePointerCleanupRef.current === abortCleanup) {
        activePointerCleanupRef.current = null
      }
      if (moved) void persistGraph()
    }

    const abortCleanup = () => {
      if (finished) return
      finished = true
      detachListeners()
    }

    activePointerCleanupRef.current = abortCleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  return (
    <>
      {annotations.map((ann) => {
        const ownerGrp = groups.find((g) => getGroupMemberIds(g).includes(ann.id))
        if (ownerGrp && collapsedGroups[ownerGrp.id]) return null
        const selected = selectedAnnotationId === ann.id || selectedIds.includes(ann.id)
        const editing = editingId === ann.id
        const tone: AnnotationTone = ann.tone || (ann.kind === 'divider' ? 'subtle' : 'primary')

        if (ann.kind === 'divider') {
          const isVert = ann.orientation === 'vertical'
          const weight = ann.weight || 1
          const length = isVert ? Math.max(60, ann.h || 260) : Math.max(80, ann.w || 480)
          return (
            <div
              key={ann.id}
              id={`fcann_${ann.id}`}
              className={`fc-ann fc-ann-divider is-tone-${tone} is-w-${weight} ${isVert ? 'is-vertical' : 'is-horizontal'} ${selected ? 'is-selected' : ''}`}
              style={{
                transform: `translate3d(${ann.x}px, ${ann.y}px, 0)`,
                width: isVert ? 24 : length,
                height: isVert ? length : 24,
              }}
              onMouseDown={(e) => startDrag(ann, e)}
              onDoubleClick={(e) => {
                e.stopPropagation()
                setSelectedAnnotationId(ann.id)
                beginEdit(ann)
              }}
            >
              {selected && (
                <div className="fc-ann-toolbar" onMouseDown={(e) => e.stopPropagation()}>
                  <div className="fc-ann-dots">
                    {TONE_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        className={`fc-ann-dot ${tone === sw.id ? 'is-on' : ''}`}
                        style={{ backgroundColor: sw.color }}
                        title={sw.title}
                        onClick={() => updateAnnotation(ann.id, { tone: sw.id })}
                      />
                    ))}
                  </div>
                  <span className="fc-ann-sep" />
                  <div className="fc-ann-seg">
                    {DIVIDER_WEIGHTS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        className={`fc-ann-btn ${weight === w ? 'is-on' : ''}`}
                        title={`${w}px`}
                        onClick={() => updateAnnotation(ann.id, { weight: w })}
                      >
                        <span className="fc-ann-line-ico" style={{ height: w }} />
                      </button>
                    ))}
                  </div>
                  <span className="fc-ann-sep" />
                  <button
                    type="button"
                    className="fc-ann-btn"
                    title={isVert ? '切换水平线' : '切换垂直线'}
                    onClick={() =>
                      updateAnnotation(ann.id, {
                        orientation: isVert ? 'horizontal' : 'vertical',
                        w: isVert ? Math.max(240, ann.h || 420) : 24,
                        h: isVert ? 24 : Math.max(180, ann.w || 280),
                      })
                    }
                  >
                    {isVert ? '—' : '|'}
                  </button>
                  <button
                    type="button"
                    className="fc-ann-btn is-danger"
                    title="删除"
                    onClick={() => deleteAnnotation(ann.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              )}

              {isVert ? (
                <div className="fc-ann-rule-v-wrap">
                  <span className="fc-ann-rule-v" />
                  {editing ? (
                    <input
                      className="fc-ann-label-input is-vertical"
                      autoFocus
                      value={editDraft}
                      placeholder="标头…"
                      onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onBlur={() => commitEdit(ann)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          commitEdit(ann)
                        } else if (e.key === 'Escape') {
                          e.stopPropagation()
                          e.preventDefault()
                          cancelEdit()
                        }
                      }}
                    />
                  ) : (
                    ann.label && <span className="fc-ann-label is-vertical">{ann.label}</span>
                  )}
                  {(ann.label || editing) && <span className="fc-ann-rule-v" />}
                </div>
              ) : (
                <div className="fc-ann-rule-h-wrap">
                  <span className="fc-ann-rule-h" />
                  {editing ? (
                    <input
                      className="fc-ann-label-input"
                      autoFocus
                      value={editDraft}
                      placeholder="标头…"
                      onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onBlur={() => commitEdit(ann)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          commitEdit(ann)
                        } else if (e.key === 'Escape') {
                          e.stopPropagation()
                          e.preventDefault()
                          cancelEdit()
                        }
                      }}
                    />
                  ) : (
                    ann.label && <span className="fc-ann-label">{ann.label}</span>
                  )}
                  {(ann.label || editing) && <span className="fc-ann-rule-h" />}
                </div>
              )}

              {selected && (
                <>
                  <span
                    className={`fc-ann-handle ${isVert ? 'is-top' : 'is-left'}`}
                    onMouseDown={(e) => startResize(ann, 'start', e)}
                  />
                  <span
                    className={`fc-ann-handle ${isVert ? 'is-bottom' : 'is-right'}`}
                    onMouseDown={(e) => startResize(ann, 'end', e)}
                  />
                </>
              )}
            </div>
          )
        }

        const size: AnnotationTextSize = ann.size || 'title'
        const isBold = ann.bold ?? (size === 'display' || size === 'title')
        const recentMark = recentAnnEdits[ann.id]
        const hasInlineDiff = Boolean(recentMark?.prevText != null && recentMark.prevText !== (ann.text || ''))

        return (
          <div
            key={ann.id}
            id={`fcann_${ann.id}`}
            className={`fc-ann fc-ann-text is-size-${size} is-tone-${tone} ${isBold ? 'is-bold' : ''} ${selected ? 'is-selected' : ''} ${recentMark && !hasInlineDiff ? 'is-recent-edit' : ''}`}
            style={{
              transform: `translate3d(${ann.x}px, ${ann.y}px, 0)`,
              width: ann.w ? Math.max(120, ann.w) : undefined,
            }}
            onMouseDown={(e) => startDrag(ann, e)}
            onDoubleClick={(e) => {
              e.stopPropagation()
              setSelectedAnnotationId(ann.id)
              beginEdit(ann)
            }}
          >
            {selected && (
              <div className="fc-ann-toolbar" onMouseDown={(e) => e.stopPropagation()}>
                <div className="fc-ann-dots">
                  {TONE_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      className={`fc-ann-dot ${tone === sw.id ? 'is-on' : ''}`}
                      style={{ backgroundColor: sw.color }}
                      title={sw.title}
                      onClick={() => updateAnnotation(ann.id, { tone: sw.id })}
                    />
                  ))}
                </div>
                <span className="fc-ann-sep" />
                <div className="fc-ann-seg">
                  {TEXT_SIZES.map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      className={`fc-ann-btn ${size === sz.id ? 'is-on' : ''}`}
                      onClick={() => updateAnnotation(ann.id, { size: sz.id })}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
                <span className="fc-ann-sep" />
                <button
                  type="button"
                  className={`fc-ann-btn ${isBold ? 'is-on' : ''}`}
                  title="粗体"
                  onClick={() => updateAnnotation(ann.id, { bold: !isBold })}
                >
                  <strong>B</strong>
                </button>
                <button
                  type="button"
                  className="fc-ann-btn is-danger"
                  title="删除"
                  onClick={() => deleteAnnotation(ann.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            )}

            {editing ? (
              <textarea
                className="fc-ann-textarea"
                autoFocus
                rows={Math.max(1, editDraft.split('\n').length)}
                value={editDraft}
                onMouseDown={(e) => e.stopPropagation()}
                onChange={(e) => setEditDraft(e.target.value)}
                onBlur={() => commitEdit(ann)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation()
                    e.preventDefault()
                    cancelEdit()
                  }
                }}
              />
            ) : (
              <div className="fc-ann-text-body">
                {ann.text ? renderAnnotationRichText(ann.text, recentMark?.prevText) : '双击输入文字'}
              </div>
            )}

            {selected && (
              <span
                className="fc-ann-handle is-right"
                onMouseDown={(e) => startResize(ann, 'end', e)}
              />
            )}
          </div>
        )
      })}
    </>
  )
}

export default memo(CanvasAnnotationLayer)
