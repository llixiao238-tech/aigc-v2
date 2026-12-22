import {
  FolderKanban,
  GitCompare,
  LayoutGrid,
  Maximize2,
  Play,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'

export default function CanvasToolRail() {
  const {
    cam,
    nodes,
    selectedIds,
    undoStack,
    redoStack,
    undo,
    redo,
    autoLayout,
    requestCamera,
    createGroup,
    createOldBranchSnapshot,
    runNodesBatch,
    deleteNodes,
    setSelectedIds,
  } = useCanvasGraphStore()
  const { setAddNodeMenu, openConfirm, showToast } = useCanvasUiStore()

  const selectedNodes = nodes.filter((n) => selectedIds.includes(n.id))
  const runnableSelected = selectedNodes.filter((n) => n.type === 'tool')

  const openAddMenuAtRail = () => {
    const cx = Math.round((-cam.x + window.innerWidth * 0.42) / Math.max(0.25, cam.scale))
    const cy = Math.round((-cam.y + window.innerHeight * 0.36) / Math.max(0.25, cam.scale))
    setAddNodeMenu({ x: 76, y: Math.round(window.innerHeight * 0.36), canvasX: cx, canvasY: cy })
  }

  return (
    <>
      {/* 左侧悬浮极简工具条（0px 遮挡底部 FlowVoiceStage） */}
      <nav className="fc-left-rail" aria-label="画布快捷工具">
        <button
          type="button"
          className="fc-rail-btn is-primary"
          title="添加节点 (或画布空白处右键)"
          aria-label="添加节点"
          onClick={openAddMenuAtRail}
        >
          <Plus size={18} />
        </button>

        <div className="fc-rail-sep" />

        <button
          type="button"
          className="fc-rail-btn"
          title="一键整理画布排版"
          aria-label="自动整理排版"
          onClick={() => {
            const cnt = autoLayout()
            if (cnt > 0) showToast(`已整理 ${cnt} 个节点拓扑布局`)
          }}
        >
          <LayoutGrid size={16} />
        </button>

        <button
          type="button"
          className="fc-rail-btn"
          title="适配全部节点视角"
          aria-label="适配视角"
          onClick={() => requestCamera({ kind: 'fit_all' })}
        >
          <Maximize2 size={16} />
        </button>

        <div className="fc-rail-sep" />

        <button
          type="button"
          className="fc-rail-btn"
          title="撤销 (Ctrl+Z)"
          aria-label="撤销"
          disabled={undoStack.length === 0}
          style={{ opacity: undoStack.length ? 1 : 0.35 }}
          onClick={undo}
        >
          <Undo2 size={16} />
        </button>

        <button
          type="button"
          className="fc-rail-btn"
          title="重做 (Ctrl+Y)"
          aria-label="重做"
          disabled={redoStack.length === 0}
          style={{ opacity: redoStack.length ? 1 : 0.35 }}
          onClick={redo}
        >
          <Redo2 size={16} />
        </button>

        <div className="fc-rail-sep" />

        <button
          type="button"
          className="fc-rail-zoom tabular"
          title="点击重置 100%"
          onClick={() => requestCamera({ kind: 'reset_zoom' })}
        >
          {Math.round(cam.scale * 100)}%
        </button>
      </nav>

      {/* 顶部多选浮动操作栏（仅选中 >=2 个节点时出现，永不与底部语音栏冲突） */}
      {selectedIds.length >= 2 && (
        <div className="fc-sel-bar" role="toolbar" aria-label="批量节点操作">
          <span className="tabular" style={{ color: 'var(--fc-ink-2)', fontFamily: 'var(--fc-font-mono)' }}>
            已选 {selectedIds.length} 项
          </span>

          <button
            type="button"
            className="fc-sel-btn"
            onClick={() => {
              createGroup(selectedIds)
              showToast(`已将 ${selectedIds.length} 个节点编组`)
            }}
          >
            <FolderKanban size={13} />
            <span>成组</span>
          </button>

          <button
            type="button"
            className="fc-sel-btn"
            onClick={() => {
              createOldBranchSnapshot(selectedIds, '旧版')
              showToast('已建立左侧旧版对比分支')
            }}
          >
            <GitCompare size={13} />
            <span>留存旧版对比</span>
          </button>

          {runnableSelected.length > 0 && (
            <button
              type="button"
              className="fc-sel-btn"
              onClick={() => {
                openConfirm({
                  title: '并行运行所选节点',
                  message: `确认同时并行提交 ${runnableSelected.length} 个生成任务？任务将在后台并发执行并实时回传。`,
                  confirmLabel: `并行运行 (${runnableSelected.length})`,
                  onConfirm: async () => {
                    await runNodesBatch(runnableSelected.map((n) => n.id))
                  },
                })
              }}
            >
              <Play size={12} />
              <span>并行运行 ({runnableSelected.length})</span>
            </button>
          )}

          <button
            type="button"
            className="fc-sel-btn is-danger"
            onClick={() => {
              const allDraft = selectedNodes.length > 0 && selectedNodes.every((n) => Boolean(n.draft))
              if (allDraft) {
                deleteNodes(selectedIds)
                showToast(`已清理 ${selectedIds.length} 个草稿节点`)
                return
              }
              openConfirm({
                title: '删除所选节点',
                message: `确认从画布删除这 ${selectedIds.length} 个节点？正式素材库内已存档资产不受影响。`,
                confirmLabel: '删除',
                danger: true,
                onConfirm: () => deleteNodes(selectedIds),
              })
            }}
          >
            <Trash2 size={13} />
            <span>删除</span>
          </button>

          <button
            type="button"
            className="fc-sel-btn"
            style={{ background: 'transparent', color: 'var(--fc-ink-3)' }}
            onClick={() => setSelectedIds([])}
          >
            取消
          </button>
        </div>
      )}
    </>
  )
}
