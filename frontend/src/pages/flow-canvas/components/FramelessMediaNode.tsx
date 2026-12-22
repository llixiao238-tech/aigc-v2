import { useEffect, useRef, useState } from 'react'
import { BookmarkPlus, Check, FileText, Maximize2, Music } from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode } from '../types'
import { getVaultPointerId } from '../utils/nodeDerivation'
import VideoInlineScrubber from './VideoInlineScrubber'

interface Props {
  node: FlowCanvasNode
  onStartDragNode: (nodeId: string, e: React.MouseEvent) => void
  onStartWireFromNode: (nodeId: string, e: React.MouseEvent) => void
  onContextMenu: (nodeId: string, e: React.MouseEvent) => void
}

export default function FramelessMediaNode({
  node,
  onStartDragNode,
  onStartWireFromNode,
  onContextMenu,
}: Props) {
  const {
    selectedIds,
    setSelectedIds,
    toggleSelectId,
    swapSourceMaterial,
    archiveNodeToVault,
    promoteNodes,
    syncPlaySeq,
    syncPlayGroupId,
    groups,
    framedPulse,
  } = useCanvasGraphStore()
  const {
    showIndexBadges,
    stickyHandleByNodeId,
    candidateBadges,
    dangerPreviewIds,
    searchHighlightIds,
    recordPointerHover,
    setFocusNodeId,
  } = useCanvasFlowStore()
  const { openHeroPreview, locateInVault, showToast } = useCanvasUiStore()
  const { materials } = useCanvasVaultStore()

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [scanAnim, setScanAnim] = useState(false)
  const prevUrlRef = useRef(node.outputUrl)

  useEffect(() => {
    if (node.outputUrl && prevUrlRef.current && node.outputUrl !== prevUrlRef.current) {
      setScanAnim(true)
      const t = window.setTimeout(() => setScanAnim(false), 720)
      prevUrlRef.current = node.outputUrl
      return () => window.clearTimeout(t)
    }
    prevUrlRef.current = node.outputUrl
  }, [node.outputUrl])

  // 响应任意分组的「同步重播」信号
  useEffect(() => {
    if (!syncPlaySeq || !syncPlayGroupId || node.kind !== 'VIDEO') return
    const grp = groups.find((g) => g.id === syncPlayGroupId)
    if (!grp) return
    if (grp.nodeIds.includes(node.id) || grp.agentMeta?.pairedNodeIds?.includes(node.id)) {
      const v = videoRef.current
      if (v) {
        v.currentTime = 0
        void v.play().catch(() => {})
      }
    }
  }, [syncPlaySeq, syncPlayGroupId, groups, node.id, node.kind])

  const selected = selectedIds.includes(node.id)
  const isDanger = dangerPreviewIds.includes(node.id)
  const isSearchHit = searchHighlightIds.includes(node.id)
  const isFramedPulse = framedPulse?.kind === 'node' && framedPulse.ids.includes(node.id)
  const handleNum = stickyHandleByNodeId[node.id]
  const candidateNum = candidateBadges[node.id]
  const vaultId = getVaultPointerId(node)
  const width = node.w || (node.draft ? 340 : 380)
  const mediaUrl = node.outputUrl ? resolveMediaUrl(node.outputUrl) : ''
  const isVideo = node.kind === 'VIDEO' && Boolean(mediaUrl)

  const handleDropMaterial = (e: React.DragEvent) => {
    const rawId = e.dataTransfer.getData('application/x-flow-material')
    if (!rawId) return
    e.preventDefault()
    e.stopPropagation()
    const mat = materials.find((m) => m.id === Number(rawId))
    if (mat) swapSourceMaterial(node.id, mat)
  }

  return (
    <div
      id={`fcnode_${node.id}`}
      className={`fc-node ${node.draft ? 'is-draft' : ''} ${selected ? 'is-selected' : ''} ${isDanger ? 'is-danger' : ''} ${
        isSearchHit ? 'is-search-hit' : ''
      } ${isVideo ? 'has-video-tl' : ''} ${isFramedPulse ? 'is-framed-pulse' : ''}`}
      style={{
        width,
        transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
      }}
      onMouseEnter={() => recordPointerHover(node.id)}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest('button, input, .fc-port-out, .fc-video-tl')) return
        e.stopPropagation()
        setFocusNodeId(node.id)
        if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
        else if (!selected) setSelectedIds([node.id])
        onStartDragNode(node.id, e)
      }}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('button, .fc-video-tl, .fc-node-head')) return
        e.stopPropagation()
        setSelectedIds([node.id])
        setFocusNodeId(node.id)
        // 递进式双击：远景先平滑推近聚焦至光学台面中央（便于看细节与拖视频时间轴）；已在聚焦态再双击升级全屏 Hero 预览
        useCanvasGraphStore.getState().requestCamera({
          kind: 'focus',
          nodeIds: [node.id],
          toggleReturn: !mediaUrl,
          onAlreadyFocused: mediaUrl ? () => openHeroPreview(node.id) : undefined,
        })
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!selected) setSelectedIds([node.id])
        onContextMenu(node.id, e)
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-flow-material')) e.preventDefault()
      }}
      onDrop={handleDropMaterial}
    >
      {showIndexBadges && handleNum != null && (
        <span className="fc-handle-badge">#{handleNum}</span>
      )}
      {candidateNum != null && <span className="fc-candidate-badge">{candidateNum}</span>}

      {/* 极简外部顶栏（仅普通工作态/草稿微标 + 弱入库定位指针，画面零遮挡） */}
      <div
        className="fc-node-head"
        style={{ opacity: selected || node.draft ? 0.92 : 0.72 }}
        onMouseDown={(e) => {
          e.stopPropagation()
          onStartDragNode(node.id, e)
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          setSelectedIds([node.id])
          setFocusNodeId(node.id)
          useCanvasGraphStore.getState().requestCamera({
            kind: 'focus',
            nodeIds: [node.id],
            toggleReturn: true,
          })
        }}
      >
        <div className="fc-node-title-wrap">
          <span className="fc-node-name">{node.title}</span>
          {node.draft && <span className="fc-draft-tag">草稿</span>}
        </div>
        {vaultId != null && (
          <button
            type="button"
            className="fc-vault-link-pill"
            title="在正式素材库中定位"
            onClick={(e) => {
              e.stopPropagation()
              locateInVault(vaultId)
            }}
          >
            已入库
          </button>
        )}
      </div>

      {/* 输出端口 */}
      <span
        className="fc-port-out"
        title="拖拽连线到下游工具节点"
        onMouseDown={(e) => {
          e.stopPropagation()
          onStartWireFromNode(node.id, e)
        }}
      />

      {/* 无框纯净画幅 */}
      <div className="fc-viewport">
        {mediaUrl && node.kind === 'VIDEO' ? (
          <video
            ref={videoRef}
            className="fc-media"
            src={mediaUrl}
            muted
            loop
            playsInline
            preload="metadata"
          />
        ) : mediaUrl && node.kind === 'IMAGE' ? (
          <img className="fc-media" src={mediaUrl} alt={node.title} draggable={false} />
        ) : node.kind === 'AUDIO' ? (
          <div className="fc-placeholder">
            <Music size={26} />
            <span>{node.title}</span>
          </div>
        ) : (
          <div className="fc-placeholder" style={{ padding: 18, textAlign: 'left', alignItems: 'flex-start' }}>
            <FileText size={20} />
            <span style={{ color: '#ffffff', fontWeight: 600 }}>{node.title}</span>
            {node.excerpt && (
              <span style={{ fontSize: 12, color: 'var(--fc-ink-3)', lineHeight: 1.5 }}>
                {node.excerpt.slice(0, 110)}
              </span>
            )}
          </div>
        )}

        {scanAnim && <div className="fc-scan-blade" />}

        {/* 悬停极简快捷按钮 */}
        <div className="fc-node-quick-bar">
          {node.draft && (
            <button
              type="button"
              className="fc-node-quick-btn"
              title="留用为普通工作节点"
              onClick={(e) => {
                e.stopPropagation()
                promoteNodes([node.id])
                showToast(`已留用：${node.title}`)
              }}
            >
              <Check size={13} />
            </button>
          )}
          {mediaUrl && (
            <button
              type="button"
              className="fc-node-quick-btn"
              title="影院全屏预览"
              onClick={(e) => {
                e.stopPropagation()
                openHeroPreview(node.id)
              }}
            >
              <Maximize2 size={13} />
            </button>
          )}
          {vaultId == null && (node.outputFileRef || node.outputUrl) && (
            <button
              type="button"
              className="fc-node-quick-btn"
              title="复制到项目正式素材库"
              onClick={(e) => {
                e.stopPropagation()
                void archiveNodeToVault(node.id, 'new')
              }}
            >
              <BookmarkPlus size={13} />
            </button>
          )}
        </div>
      </div>

      {/* 篇章 3：视频节点内嵌精准时间轴与语音打点条 */}
      {isVideo && (
        <VideoInlineScrubber
          nodeId={node.id}
          videoRef={videoRef}
          markInSec={node.markInSec}
          markOutSec={node.markOutSec}
          compact={Boolean(node.draft)}
        />
      )}
    </div>
  )
}
