import type { ReactNode } from 'react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import type { ModalityKind } from '../../workspace/atomicTools'
import type { VideoGenMode, WorkspaceNode } from '../../workspace/types'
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
  /** 视频生成模式（首帧 / 首尾帧时自动标注槽位角色并约束上限） */
  videoMode?: VideoGenMode
  onAddCanvasNode: (picked: FlowCanvasNode) => void
  onAddMaterial: (mat: WorkspaceNode) => void
  onRemoveUpstream: (srcId: string) => void
  onClickInsertRef: (srcNode: FlowCanvasNode) => void
  /** 同行右侧操作位（如导演空间光圈按钮） */
  trailingAction?: ReactNode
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
  videoMode,
  onAddCanvasNode,
  onAddMaterial,
  onRemoveUpstream,
  onClickInsertRef,
  trailingAction,
}: Props) {
  const excludeIds = new Set([nodeId, ...upstreams.map((u) => u.id)])
  const imageUpstreams = upstreams.filter((u) => u.kind === 'IMAGE')
  const hideAddBtn =
    accepts.length === 0 ||
    (videoMode === 'first-frame' && imageUpstreams.length >= 1) ||
    (videoMode === 'first-last-frame' && imageUpstreams.length >= 2)

  let imgRoleSeq = 0

  return (
    <div className="fc-unified-inputs" onMouseDown={(e) => e.stopPropagation()}>
      <div className="fc-uinput-list">
        {upstreams.map((u) => {
          const thumbUrl = u.outputUrl ? resolveMediaUrl(u.outputUrl) : ''
          let roleBadge: string | null = null
          let isIgnored = false
          if (u.kind === 'IMAGE' && (videoMode === 'first-frame' || videoMode === 'first-last-frame')) {
            if (imgRoleSeq === 0) roleBadge = '首帧'
            else if (imgRoleSeq === 1 && videoMode === 'first-last-frame') roleBadge = '尾帧'
            else isIgnored = true
            imgRoleSeq += 1
          }
          const chipTitle = isIgnored
            ? `${u.title}（${videoMode === 'first-frame' ? '当前为首帧模式，此图不参与生成' : '首尾帧模式仅取前 2 张，此图不参与生成'}）`
            : `${roleBadge ? `[${roleBadge}] ` : ''}${u.title}（拖入或点击引用）`
          return (
            <div
              key={u.id}
              className={`fc-uinput-chip ${isIgnored ? 'is-ignored' : ''}`}
              draggable
              title={chipTitle}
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
              {roleBadge && <span className="fc-uinput-role">{roleBadge}</span>}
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

        {!hideAddBtn && (
          <FlowSlotVaultPicker
            accepts={accepts}
            vaultMaterials={vaultMaterials}
            canvasNodes={allNodes}
            excludeNodeIds={excludeIds}
            onPickCanvasNode={onAddCanvasNode}
            onPickMaterial={onAddMaterial}
          />
        )}
      </div>

      {trailingAction && <div className="fc-uinput-trailing">{trailingAction}</div>}
    </div>
  )
}
