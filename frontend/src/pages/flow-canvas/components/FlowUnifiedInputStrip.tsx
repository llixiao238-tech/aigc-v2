import { resolveMediaUrl } from '../../../lib/mediaUrl'
import type { ModalityKind } from '../../workspace/atomicTools'
import type { WorkspaceNode } from '../../workspace/types'
import type { FlowCanvasNode } from '../types'
import { FlowSlotVaultPicker } from './FlowNodePopovers'
import { SculptCloseIcon } from './FlowSculptIcons'

export const FLOW_REF_DRAG_MIME = 'application/x-flow-ref-node'

interface Props {
  nodeId: string
  upstreams: FlowCanvasNode[]
  allNodes: FlowCanvasNode[]
  vaultMaterials: WorkspaceNode[]
  accepts: ModalityKind[]
  onAddCanvasNode: (picked: FlowCanvasNode) => void
  onAddMaterial: (mat: WorkspaceNode) => void
  onRemoveUpstream: (srcId: string) => void
  onClickInsertRef: (srcNode: FlowCanvasNode) => void
}

/**
 * 统一接入素材条（挂在右/左栏输入框正上方，无分割线）：
 * - 展示所有已连入上游素材缩略图
 * - 可直接拖拽缩略图到下方输入栏插入 `@素材名` 行内引用芯片，或单击快捷插入
 * - 悬停出 × 断开连线
 * - 末尾极简 + 按钮，选中画布节点或素材库素材后自动连线
 */
export default function FlowUnifiedInputStrip({
  nodeId,
  upstreams,
  allNodes,
  vaultMaterials,
  accepts,
  onAddCanvasNode,
  onAddMaterial,
  onRemoveUpstream,
  onClickInsertRef,
}: Props) {
  const excludeIds = new Set([nodeId, ...upstreams.map((u) => u.id)])

  return (
    <div className="fc-unified-inputs" onMouseDown={(e) => e.stopPropagation()}>
      {upstreams.map((u) => {
        const thumbUrl = u.outputUrl ? resolveMediaUrl(u.outputUrl) : ''
        return (
          <div
            key={u.id}
            className="fc-uinput-chip"
            draggable
            title={`${u.title}（拖入或点击引用）`}
            onDragStart={(e) => {
              e.stopPropagation()
              e.dataTransfer.setData(FLOW_REF_DRAG_MIME, u.id)
              e.dataTransfer.effectAllowed = 'copy'
            }}
            onClick={(e) => {
              e.stopPropagation()
              onClickInsertRef(u)
            }}
          >
            {thumbUrl && u.kind === 'VIDEO' ? (
              <video src={thumbUrl} muted playsInline preload="metadata" draggable={false} />
            ) : thumbUrl ? (
              <img src={thumbUrl} alt={u.title} draggable={false} />
            ) : (
              <span className="fc-uinput-txt">{u.title.slice(0, 2)}</span>
            )}
            <button
              type="button"
              className="fc-uinput-rm"
              aria-label="断开接入"
              title="断开"
              onClick={(e) => {
                e.stopPropagation()
                onRemoveUpstream(u.id)
              }}
            >
              <SculptCloseIcon size={9} />
            </button>
          </div>
        )
      })}

      <FlowSlotVaultPicker
        accepts={accepts}
        vaultMaterials={vaultMaterials}
        canvasNodes={allNodes}
        excludeNodeIds={excludeIds}
        onPickCanvasNode={onAddCanvasNode}
        onPickMaterial={onAddMaterial}
      />
    </div>
  )
}
