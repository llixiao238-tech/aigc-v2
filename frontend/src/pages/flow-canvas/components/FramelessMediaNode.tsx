import { useEffect, useRef, useState } from 'react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode } from '../types'
import { findGalleryItemRecipe } from '../utils/gallerySearch'
import { getVaultPointerId } from '../utils/nodeDerivation'
import {
  FlatAudioModIcon,
  FlatImageModIcon,
  FlatVideoModIcon,
  SculptAudioIcon,
  SculptSparkIcon,
} from './FlowSculptIcons'

interface Props {
  node: FlowCanvasNode
  isDragging?: boolean
  wireHighlight?: 'compat' | 'dim' | null
  onStartDragNode: (nodeId: string, e: React.MouseEvent) => void
  onStartWireFromNode: (nodeId: string, e: React.MouseEvent) => void
  onFinishWireToSource: (fromNodeId: string) => void
  onContextMenu: (nodeId: string, e: React.MouseEvent) => void
}

export default function FramelessMediaNode({
  node,
  isDragging = false,
  wireHighlight = null,
  onStartDragNode,
  onStartWireFromNode,
  onFinishWireToSource,
  onContextMenu,
}: Props) {
  const {
    selectedIds,
    setSelectedIds,
    toggleSelectId,
    swapSourceMaterial,
    addTextNode,
    updateNode,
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
  const { openHeroPreview, locateInVault, setHoveredNodeId } = useCanvasUiStore()
  const { materials } = useCanvasVaultStore()

  const textCardRef = useRef<HTMLDivElement | null>(null)
  const [scanAnim, setScanAnim] = useState(false)
  const [editingText, setEditingText] = useState(false)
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

  const selected = selectedIds.includes(node.id)
  const isDanger = dangerPreviewIds.includes(node.id)
  const isSearchHit = searchHighlightIds.includes(node.id)
  const isFramedPulse = framedPulse?.kind === 'node' && framedPulse.ids.includes(node.id)
  const handleNum = stickyHandleByNodeId[node.id]
  const candidateNum = candidateBadges[node.id]
  const vaultId = getVaultPointerId(node)
  const width = node.w || (node.kind === 'DOCUMENT' ? 360 : node.draft ? 340 : 380)
  const mediaUrl = node.outputUrl ? resolveMediaUrl(node.outputUrl) : ''
  const isTextDoc = node.kind === 'DOCUMENT'
  const textBody = node.content ?? node.excerpt ?? ''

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
      className={`fc-node ${selected ? 'is-selected' : ''} ${
        isDragging ? 'is-dragging' : ''
      } ${isDanger ? 'is-danger' : ''} ${isSearchHit ? 'is-search-hit' : ''} ${
        isFramedPulse ? 'is-framed-pulse' : ''
      } ${
        wireHighlight === 'compat' ? 'is-wire-compat' : wireHighlight === 'dim' ? 'is-wire-dim' : ''
      }`}
      style={{
        width,
        transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
      }}
      onMouseEnter={() => {
        recordPointerHover(node.id)
        setHoveredNodeId(node.id)
      }}
      onMouseLeave={() => setHoveredNodeId(null)}
      onMouseDown={(e) => {
        if (e.button !== 0) return
        if ((e.target as HTMLElement).closest('button, input, textarea, .fc-port-out, .fc-video-tl')) return
        e.stopPropagation()
        e.preventDefault()
        setFocusNodeId(node.id)
        if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
        else if (!selected) setSelectedIds([node.id])
        onStartDragNode(node.id, e)
      }}
      onMouseUp={() => {
        onFinishWireToSource(node.id)
      }}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('button, .fc-video-tl, .fc-node-head')) return
        e.stopPropagation()
        if (isTextDoc) {
          setSelectedIds([node.id])
          setFocusNodeId(node.id)
          setEditingText(true)
          return
        }
        setSelectedIds([node.id])
        setFocusNodeId(node.id)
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
      {candidateNum != null && <span className="fc-candidate-badge">{candidateNum}</span>}

      {/* 非文本素材节点极简顶栏（模态图标 + 名称 + 静默入库定位光点） */}
      {!isTextDoc && (
        <div
          className="fc-node-head"
          onMouseDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
            e.stopPropagation()
            e.preventDefault()
            setFocusNodeId(node.id)
            if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
            else if (!selected) setSelectedIds([node.id])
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
            <span className="fc-node-mod-ico" aria-hidden="true">
              {node.kind === 'VIDEO' ? (
                <FlatVideoModIcon size={13} />
              ) : node.kind === 'AUDIO' ? (
                <FlatAudioModIcon size={13} />
              ) : (
                <FlatImageModIcon size={13} />
              )}
            </span>
            <span className="fc-node-name">{node.title}</span>
          </div>
          {vaultId != null && (
            <button
              type="button"
              className="fc-vault-dot-btn"
              title="在素材库中定位"
              aria-label="在素材库中定位"
              onClick={(e) => {
                e.stopPropagation()
                locateInVault(vaultId)
              }}
            />
          )}
        </div>
      )}

      {/* 无框画幅 / 宣纸文本卡 */}
      <div className="fc-viewport-shell">
        {!isTextDoc && (
          <span
            className={`fc-port-out ${wireHighlight === 'compat' ? 'is-wire-ready' : ''}`}
            data-port="out"
            onMouseDown={(e) => {
              if (e.button !== 0) return
              e.stopPropagation()
              e.preventDefault()
              onStartWireFromNode(node.id, e)
            }}
            onMouseUp={(e) => {
              e.stopPropagation()
              onFinishWireToSource(node.id)
            }}
          />
        )}

        {isTextDoc ? (
          <div
            ref={textCardRef}
            className={`fc-text-card ${editingText ? 'is-editing' : ''}`}
            onBlur={(e) => {
              const next = e.relatedTarget as Node | null
              if (!next || !textCardRef.current?.contains(next)) {
                setEditingText(false)
              }
            }}
          >
            <div className="fc-text-card-head">
              {showIndexBadges && handleNum != null && (
                <span className="fc-handle-badge is-inline">#{handleNum}</span>
              )}
              {editingText ? (
                <input
                  className="fc-text-title-input"
                  value={node.title}
                  onMouseDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setEditingText(false)
                  }}
                  onChange={(e) => updateNode(node.id, { title: e.target.value }, { skipUndo: true })}
                  placeholder="无标题"
                />
              ) : (
                <div className="fc-text-title-read">{node.title || '无标题'}</div>
              )}
            </div>
            {editingText ? (
              <textarea
                className="fc-text-editor"
                autoFocus
                value={textBody}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingText(false)
                }}
                placeholder="写下想法…"
                onChange={(e) =>
                  updateNode(
                    node.id,
                    { content: e.target.value, excerpt: e.target.value.slice(0, 220) },
                    { skipUndo: true },
                  )
                }
              />
            ) : (
              <div className="fc-text-read" onWheel={(e) => e.stopPropagation()}>
                {textBody || <span className="fc-text-placeholder">双击编辑…</span>}
              </div>
            )}
          </div>
        ) : (
          <div className="fc-viewport">
            {showIndexBadges && handleNum != null && <span className="fc-handle-badge">#{handleNum}</span>}
            {mediaUrl && node.kind === 'VIDEO' ? (
              <video
                className="fc-media"
                src={mediaUrl}
                muted
                loop
                playsInline
                preload="metadata"
                draggable={false}
              />
            ) : mediaUrl && node.kind === 'IMAGE' ? (
              <img className="fc-media" src={mediaUrl} alt={node.title} draggable={false} />
            ) : node.kind === 'AUDIO' ? (
              <div className="fc-placeholder">
                <SculptAudioIcon size={24} />
              </div>
            ) : (
              <div className="fc-placeholder" />
            )}

            {scanAnim && <div className="fc-scan-blade" />}

            {node.galleryItemId && (
              <div className="fc-node-quick-bar">
                <button
                  type="button"
                  className="fc-node-quick-btn"
                  title="展开配方"
                  aria-label="展开配方"
                  onClick={(e) => {
                    e.stopPropagation()
                    const hit = findGalleryItemRecipe(node.galleryItemId!)
                    if (!hit?.hiddenRecipe?.prompt) return
                    addTextNode({
                      title: hit.title,
                      content: hit.hiddenRecipe.prompt,
                      pos: { x: node.x + width + 44, y: node.y },
                    })
                  }}
                >
                  <SculptSparkIcon size={13} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
