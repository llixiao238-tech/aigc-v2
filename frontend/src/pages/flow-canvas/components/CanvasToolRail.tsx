import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRightLeft, LayoutGrid } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { findToolById } from '../../workspace/atomicTools'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { hasAnyConnectedEdges } from '../utils/nodeDerivation'
import {
  SculptArchiveIcon,
  SculptCompareIcon,
  SculptFitIcon,
  SculptGroupIcon,
  SculptPanMoveIcon,
  SculptPlayIcon,
  SculptRedoIcon,
  SculptTimelineIcon,
  SculptTrashIcon,
  SculptUndoIcon,
} from './FlowSculptIcons'

const ZOOM_PRESETS = [0.5, 0.75, 1, 1.5, 2] as const

/**
 * 雕塑级左侧浮岛工具轨 & 顶部多选浮岛：
 * - 纯图标化视觉语义（零冗余说明文字）
 * - 平移 / 框选双槽位配备确定性弹簧滑块
 * - 缩放百分比支持点击弹出二级视野菜单（适应画布 / 快捷倍率），双击归位 100%
 */
export default function CanvasToolRail() {
  const {
    cam,
    nodes,
    edges,
    selectedIds,
    canUndo,
    canRedo,
    undo,
    redo,
    createGroup,
    addToolNode,
    connectEdge,
    requestCamera,
    runNodesBatch,
    autoLayout,
    archiveNodeToVault,
    deleteNodes,
  } = useCanvasGraphStore(
    useShallow((s) => ({
      cam: s.cam,
      nodes: s.nodes,
      edges: s.edges,
      selectedIds: s.selectedIds,
      canUndo: s.undoStack.length > 0,
      canRedo: s.redoStack.length > 0,
      undo: s.undo,
      redo: s.redo,
      createGroup: s.createGroup,
      addToolNode: s.addToolNode,
      connectEdge: s.connectEdge,
      requestCamera: s.requestCamera,
      runNodesBatch: s.runNodesBatch,
      autoLayout: s.autoLayout,
      archiveNodeToVault: s.archiveNodeToVault,
      deleteNodes: s.deleteNodes,
    })),
  )
  const {
    canvasPointerMode,
    setCanvasPointerMode,
    openConfirm,
    openHeroCompare,
    sendNodesToTimeline,
    showToast,
  } = useCanvasUiStore(
    useShallow((s) => ({
      canvasPointerMode: s.canvasPointerMode,
      setCanvasPointerMode: s.setCanvasPointerMode,
      openConfirm: s.openConfirm,
      openHeroCompare: s.openHeroCompare,
      sendNodesToTimeline: s.sendNodesToTimeline,
      showToast: s.showToast,
    })),
  )

  const [zoomMenuOpen, setZoomMenuOpen] = useState(false)
  const zoomWrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!zoomMenuOpen) return
    const onDown = (e: MouseEvent) => {
      if (zoomWrapRef.current && !zoomWrapRef.current.contains(e.target as Node)) {
        setZoomMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomMenuOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [zoomMenuOpen])

  const selectedNodes = nodes.filter((n) => selectedIds.includes(n.id))
  const runnableSelected = selectedNodes.filter(
    (n) =>
      n.type === 'tool' &&
      (n.toolId === 'image.generate' ||
        n.toolId === 'video.generate' ||
        n.toolId === 'image.process' ||
        n.toolId === 'video.process' ||
        n.toolId === 'audio.tts'),
  )
  const archivableSelected = selectedNodes.filter(
    (n) => Boolean(n.outputFileRef || n.outputUrl || n.kind === 'DOCUMENT'),
  )
  const mediaTimelineSelected = selectedNodes.filter(
    (n) => Boolean(n.outputUrl) && (n.kind === 'IMAGE' || n.kind === 'VIDEO' || n.kind === 'AUDIO'),
  )
  const imageSelected = selectedNodes
    .filter((n) => n.kind === 'IMAGE' && Boolean(n.outputUrl))
    .sort((a, b) => Math.round(a.y / 220) - Math.round(b.y / 220) || a.x - b.x)
  const canStartEndBridge = selectedNodes.length === 2 && imageSelected.length === 2
  const totalEstCredits = runnableSelected.reduce((sum, n) => sum + (n.params?.cost || 2), 0)

  const applyZoomLevel = (targetScale: number) => {
    const cx = window.innerWidth * 0.5
    const cy = window.innerHeight * 0.5
    const curScale = Math.max(0.15, cam.scale)
    const worldX = (cx - cam.x) / curScale
    const worldY = (cy - cam.y) / curScale
    requestCamera({
      kind: 'set',
      cam: {
        x: Math.round(cx - worldX * targetScale),
        y: Math.round(cy - worldY * targetScale),
        scale: targetScale,
      },
    })
    setZoomMenuOpen(false)
  }

  const zoomPct = Math.round(cam.scale * 100)

  return (
    <>
      <nav className="fc-left-rail" aria-label="画布工具">
        {/* 单钮画布拖拽切换：默认指针模式，点亮后进入画布拖拽平移模式 */}
        <button
          type="button"
          className={`fc-rail-btn is-drag-toggle ${canvasPointerMode === 'pan' ? 'is-on' : ''}`}
          title={canvasPointerMode === 'pan' ? '退出画布拖拽 (H)' : '拖拽画布 (H / 按住空格)'}
          aria-label="拖拽画布"
          aria-pressed={canvasPointerMode === 'pan'}
          onClick={() => setCanvasPointerMode(canvasPointerMode === 'pan' ? 'select' : 'pan')}
        >
          <SculptPanMoveIcon size={17} />
        </button>

        <div className="fc-rail-sep" />

        {/* 撤销 / 重做 */}
        <button
          type="button"
          className="fc-rail-btn"
          title="撤销 (Ctrl+Z)"
          aria-label="撤销"
          disabled={!canUndo}
          onClick={undo}
        >
          <SculptUndoIcon size={15} />
        </button>

        <button
          type="button"
          className="fc-rail-btn"
          title="重做 (Ctrl+Shift+Z)"
          aria-label="重做"
          disabled={!canRedo}
          onClick={redo}
        >
          <SculptRedoIcon size={15} />
        </button>

        <div className="fc-rail-sep" />

        {/* 整理画布排版 */}
        <button
          type="button"
          className="fc-rail-btn"
          title="整理画布"
          aria-label="整理画布"
          disabled={nodes.length === 0}
          onClick={() => {
            const count = autoLayout()
            if (count > 0) {
              requestCamera({ kind: 'fit_all' })
              showToast(`已整理 ${count} 个节点`)
            }
          }}
        >
          <LayoutGrid size={15} strokeWidth={1.7} />
        </button>

        {/* 缩放倍率 + 弹出二级缩放菜单 */}
        <div ref={zoomWrapRef} className="fc-rail-zoom-wrap">
          <button
            type="button"
            className={`fc-rail-zoom tabular ${zoomMenuOpen ? 'is-open' : ''}`}
            title="缩放（双击 100%）"
            aria-expanded={zoomMenuOpen}
            onClick={() => setZoomMenuOpen((v) => !v)}
            onDoubleClick={() => {
              setZoomMenuOpen(false)
              requestCamera({ kind: 'reset_zoom' })
            }}
          >
            {zoomPct}%
          </button>

          <AnimatePresence>
            {zoomMenuOpen && (
              <motion.div
                className="fc-zoom-pop"
                role="menu"
                initial={{ opacity: 0, x: -8, scale: 0.95 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -6, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
                <button
                  type="button"
                  role="menuitem"
                  className="fc-zoom-pop-item"
                  onClick={() => {
                    setZoomMenuOpen(false)
                    requestCamera({ kind: 'fit_all' })
                  }}
                >
                  <SculptFitIcon size={14} />
                  <span>适应画布</span>
                </button>
                <div className="fc-ctx-sep" />
                {ZOOM_PRESETS.map((z) => {
                  const pct = Math.round(z * 100)
                  const isCur = Math.abs(zoomPct - pct) <= 3
                  return (
                    <button
                      key={z}
                      type="button"
                      role="menuitem"
                      className={`fc-zoom-pop-item tabular ${isCur ? 'is-active' : ''}`}
                      onClick={() => applyZoomLevel(z)}
                    >
                      <span>{pct}%</span>
                    </button>
                  )
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </nav>

      {/* 顶部多选雕塑浮岛 */}
      <AnimatePresence>
        {selectedIds.length >= 2 && (
          <motion.div
            key="fc-sel-bar"
            className="fc-sel-bar"
            role="toolbar"
            aria-label="多选操作"
            initial={{ opacity: 0, y: -12, x: '-50%', scale: 0.95 }}
            animate={{ opacity: 1, y: 0, x: '-50%', scale: 1 }}
            exit={{ opacity: 0, y: -10, x: '-50%', scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.72 }}
          >
            <span className="fc-sel-count tabular">{selectedIds.length}</span>

            <span className="fc-sel-sep" aria-hidden="true" />

            {mediaTimelineSelected.filter((n) => n.kind !== 'AUDIO').length >= 2 &&
              mediaTimelineSelected.filter((n) => n.kind !== 'AUDIO').length <= 4 && (
              <button
                type="button"
                className="fc-sel-btn is-icon"
                title="并排审看"
                aria-label="并排审看"
                onClick={() =>
                  openHeroCompare(mediaTimelineSelected.filter((n) => n.kind !== 'AUDIO').map((n) => n.id))
                }
              >
                <SculptCompareIcon size={15} />
              </button>
            )}

            <button
              type="button"
              className="fc-sel-btn is-icon"
              title="成组 (Ctrl+G)"
              aria-label="成组"
              onClick={() => createGroup(selectedIds)}
            >
              <SculptGroupIcon size={15} />
            </button>

            {archivableSelected.length > 0 && (
              <button
                type="button"
                className="fc-sel-btn is-icon"
                title="批量存入素材库"
                aria-label="批量存入素材库"
                onClick={async () => {
                  let okCount = 0
                  for (const n of archivableSelected) {
                    const saved = await archiveNodeToVault(n.id, n.vaultNodeId != null ? 'overwrite' : 'new', null)
                    if (saved) okCount++
                  }
                  if (okCount > 0) showToast(`已批量归档 ${okCount} 项到素材库`)
                }}
              >
                <SculptArchiveIcon size={14} />
              </button>
            )}

            {canStartEndBridge && (
              <button
                type="button"
                className="fc-sel-btn is-icon"
                title="首尾帧生视频"
                aria-label="首尾帧生视频"
                onClick={() => {
                  const vidTool = findToolById('video.generate')
                  if (!vidTool) return
                  const [firstImg, secondImg] = imageSelected
                  const newId = addToolNode(vidTool, {
                    pos: {
                      x: Math.round(Math.max(firstImg.x, secondImg.x) + (firstImg.w || 380) + 120),
                      y: Math.round((firstImg.y + secondImg.y) / 2),
                    },
                    label: `${firstImg.title} → ${secondImg.title}`,
                    prompt: `自然平滑的电影运镜过渡，从 @${firstImg.title} 起始画面流畅演变至 @${secondImg.title} 落幅画面`,
                    openPanel: true,
                  })
                  connectEdge(firstImg.id, newId, 'startFrame')
                  connectEdge(secondImg.id, newId, 'endFrame')
                  requestCamera({ kind: 'focus', nodeIds: [firstImg.id, secondImg.id, newId] })
                  showToast('已创建首尾帧生视频节点')
                }}
              >
                <ArrowRightLeft size={14} strokeWidth={2} />
              </button>
            )}

            {mediaTimelineSelected.length > 0 && (
              <button
                type="button"
                className="fc-sel-btn is-icon"
                title="送入剪辑台"
                aria-label="送入剪辑台"
                onClick={() => sendNodesToTimeline(mediaTimelineSelected.map((n) => n.id))}
              >
                <SculptTimelineIcon size={15} />
              </button>
            )}

            {runnableSelected.length > 0 && (
              <button
                type="button"
                className="fc-sel-btn is-solid"
                onClick={() => {
                  openConfirm({
                    title: '并行生成',
                    message: `提交 ${runnableSelected.length} 个任务（约 ${totalEstCredits} 算力）。`,
                    confirmLabel: `生成 (${runnableSelected.length})`,
                    onConfirm: async () => {
                      await runNodesBatch(runnableSelected.map((n) => n.id))
                    },
                  })
                }}
              >
                <SculptPlayIcon size={11} />
                <span>生成</span>
              </button>
            )}

            <button
              type="button"
              className="fc-sel-btn is-icon is-danger"
              title="删除"
              aria-label="删除所选"
              onClick={() => {
                if (!hasAnyConnectedEdges(selectedIds, edges)) {
                  deleteNodes(selectedIds)
                  return
                }
                openConfirm({
                  title: '删除节点',
                  message: `所选 ${selectedIds.length} 个节点存在连线，确认移除？`,
                  confirmLabel: '删除',
                  danger: true,
                  onConfirm: () => deleteNodes(selectedIds),
                })
              }}
            >
              <SculptTrashIcon size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
