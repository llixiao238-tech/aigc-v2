import { memo, useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { getMaxAutoTextCardHeight, useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode } from '../types'
import { findGalleryItemRecipeAsync } from '../utils/gallerySearch'
import { getVaultPointerId } from '../utils/nodeDerivation'
import AudioInlinePlayer from './AudioInlinePlayer'
import DarkroomMarkdownView from './DarkroomMarkdownView'
import NodeResizeCorners from './NodeResizeCorners'
import VideoInlineScrubber, { pauseNodeMedia } from './VideoInlineScrubber'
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
  isOffscreen?: boolean
  wireHighlight?: 'compat' | 'dim' | null
  onStartDragNode: (nodeId: string, e: React.MouseEvent) => void
  onStartWireFromNode: (nodeId: string, e: React.MouseEvent) => void
  onFinishWireToSource: (fromNodeId: string) => void
  onContextMenu: (nodeId: string, e: React.MouseEvent) => void
}

function FramelessMediaNode({
  node,
  isDragging = false,
  isOffscreen = false,
  wireHighlight = null,
  onStartDragNode,
  onStartWireFromNode,
  onFinishWireToSource,
  onContextMenu,
}: Props) {
  const {
    selected,
    isFramedPulse,
    setSelectedIds,
    toggleSelectId,
    swapSourceMaterial,
    addTextNode,
    updateNode,
    pushUndo,
  } = useCanvasGraphStore(
    useShallow((s) => ({
      selected: s.selectedIds.includes(node.id),
      isFramedPulse: s.framedPulse?.kind === 'node' && s.framedPulse.ids.includes(node.id),
      setSelectedIds: s.setSelectedIds,
      toggleSelectId: s.toggleSelectId,
      swapSourceMaterial: s.swapSourceMaterial,
      addTextNode: s.addTextNode,
      updateNode: s.updateNode,
      pushUndo: s.pushUndo,
    })),
  )
  const {
    showIndexBadges,
    handleNum,
    candidateNum,
    isDanger,
    isSearchHit,
    recordPointerHover,
    setFocusNodeId,
  } = useCanvasFlowStore(
    useShallow((s) => ({
      showIndexBadges: s.showIndexBadges,
      handleNum: s.stickyHandleByNodeId[node.id],
      candidateNum: s.candidateBadges[node.id],
      isDanger: s.dangerPreviewIds.includes(node.id),
      isSearchHit: s.searchHighlightIds.includes(node.id),
      recordPointerHover: s.recordPointerHover,
      setFocusNodeId: s.setFocusNodeId,
    })),
  )
  const { openHeroPreview, locateInVault, setHoveredNodeId } = useCanvasUiStore(
    useShallow((s) => ({
      openHeroPreview: s.openHeroPreview,
      locateInVault: s.locateInVault,
      setHoveredNodeId: s.setHoveredNodeId,
    })),
  )

  const textCardRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const editUndoPushedRef = useRef(false)
  const [scanAnim, setScanAnim] = useState(false)
  const [editingText, setEditingText] = useState(false)
  const [naturalAspect, setNaturalAspect] = useState<number | null>(null)
  const prevUrlRef = useRef(node.outputUrl)

  useEffect(() => {
    setNaturalAspect(null)
  }, [node.outputUrl])

  const ensureTextEditUndo = () => {
    if (!editUndoPushedRef.current) {
      pushUndo()
      editUndoPushedRef.current = true
    }
  }

  useEffect(() => {
    if (node.outputUrl && prevUrlRef.current && node.outputUrl !== prevUrlRef.current) {
      setScanAnim(true)
      const t = window.setTimeout(() => setScanAnim(false), 720)
      prevUrlRef.current = node.outputUrl
      return () => window.clearTimeout(t)
    }
    prevUrlRef.current = node.outputUrl
  }, [node.outputUrl])

  useEffect(() => {
    if (isOffscreen && node.kind === 'VIDEO') {
      pauseNodeMedia(node.id)
    }
  }, [isOffscreen, node.id, node.kind])

  const vaultId = getVaultPointerId(node)
  const width = node.w || (node.kind === 'DOCUMENT' ? 360 : node.draft ? 340 : 380)
  const mediaUrl = node.outputUrl
    ? resolveMediaUrl(node.outputUrl, node.kind === 'IMAGE' ? { w: 1280, kind: 'image' } : undefined)
    : ''
  const cullMedia = isOffscreen && !selected && !isDragging
  const isTextDoc = node.kind === 'DOCUMENT'
  const framelessCaption = !isTextDoc && node.kind !== 'AUDIO' ? (node.caption || '').trim() : ''
  const showTopHead = !isTextDoc && !framelessCaption
  const textBody = node.content ?? node.excerpt ?? ''
  const hasExplicitTextH = isTextDoc && typeof node.h === 'number' && node.h > 0
  const textCardStyle = isTextDoc
    ? hasExplicitTextH
      ? { height: node.h }
      : { maxHeight: getMaxAutoTextCardHeight() }
    : undefined
  const mediaViewportStyle =
    !isTextDoc && node.kind !== 'AUDIO' && naturalAspect
      ? { aspectRatio: `${naturalAspect}` }
      : undefined

  const handleDropMaterial = (e: React.DragEvent) => {
    const rawId = e.dataTransfer.getData('application/x-flow-material')
    if (!rawId) return
    e.preventDefault()
    e.stopPropagation()
    const mat = useCanvasVaultStore.getState().materials.find((m) => m.id === Number(rawId))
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
        if ((e.target as HTMLElement).closest('button, input, textarea, .fc-port-out, .fc-video-tl, .fc-audio-player')) return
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
          editUndoPushedRef.current = false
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

      {/* 非文本素材节点极简顶栏（带底注的纯视觉参考/底图/成图卡隐藏顶栏，杜绝上下双排字夹击） */}
      {showTopHead && (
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
        <NodeResizeCorners
          nodeId={node.id}
          nodeX={node.x}
          nodeY={node.y}
          nodeW={width}
          nodeH={node.h}
          mode={isTextDoc ? 'free' : node.kind === 'AUDIO' ? 'width' : 'aspect'}
          aspectRatio={naturalAspect || 16 / 9}
          cornerRadius={isTextDoc ? 22 : 20}
          minW={isTextDoc ? 240 : node.kind === 'AUDIO' ? 240 : 180}
          maxW={isTextDoc ? 1100 : 1400}
          minH={isTextDoc ? 120 : 100}
          tone={isTextDoc ? 'dark' : 'light'}
        />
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
            className={`fc-text-card ${editingText ? 'is-editing' : ''} ${hasExplicitTextH ? 'is-sized' : ''}`}
            style={textCardStyle}
            onBlur={(e) => {
              const next = e.relatedTarget as Node | null
              if (!next || !textCardRef.current?.contains(next)) {
                setEditingText(false)
                editUndoPushedRef.current = false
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
                    if (e.key === 'Escape') {
                      setEditingText(false)
                      editUndoPushedRef.current = false
                    }
                  }}
                  onChange={(e) => {
                    ensureTextEditUndo()
                    updateNode(node.id, { title: e.target.value }, { skipUndo: true })
                  }}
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
                  if (e.key === 'Escape') {
                    setEditingText(false)
                    editUndoPushedRef.current = false
                  }
                }}
                placeholder="写下想法…"
                onChange={(e) => {
                  ensureTextEditUndo()
                  updateNode(
                    node.id,
                    { content: e.target.value, excerpt: e.target.value.slice(0, 220) },
                    { skipUndo: true },
                  )
                }}
              />
            ) : (
              <div
                className="fc-text-read"
                style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255, 255, 255, 0.16) transparent' }}
                onWheel={(e) => e.stopPropagation()}
              >
                {textBody ? (
                  <DarkroomMarkdownView content={textBody} />
                ) : (
                  <span className="fc-text-placeholder">双击编辑…</span>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="fc-viewport" style={mediaViewportStyle}>
            {showIndexBadges && handleNum != null && <span className="fc-handle-badge">#{handleNum}</span>}
            {cullMedia ? (
              <div className="fc-placeholder" />
            ) : mediaUrl && node.kind === 'VIDEO' ? (
              <video
                ref={videoRef}
                className="fc-media"
                src={mediaUrl}
                muted
                loop
                playsInline
                preload="metadata"
                draggable={false}
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget
                  if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                    setNaturalAspect(Number((vid.videoWidth / vid.videoHeight).toFixed(4)))
                  }
                  const dur = vid.duration
                  if (Number.isFinite(dur) && dur > 0) {
                    const rounded = Number(dur.toFixed(2))
                    if (node.mediaDurationSec !== rounded) {
                      updateNode(node.id, { mediaDurationSec: rounded }, { skipUndo: true })
                    }
                  }
                }}
              />
            ) : mediaUrl && node.kind === 'IMAGE' ? (
              <img
                className="fc-media"
                src={mediaUrl}
                alt={node.title}
                loading="lazy"
                decoding="async"
                draggable={false}
                onLoad={(e) => {
                  const img = e.currentTarget
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setNaturalAspect(Number((img.naturalWidth / img.naturalHeight).toFixed(4)))
                  }
                }}
              />
            ) : mediaUrl && node.kind === 'AUDIO' ? (
              <AudioInlinePlayer
                nodeId={node.id}
                src={mediaUrl}
                markInSec={node.markInSec}
                markOutSec={node.markOutSec}
              />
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
                    void findGalleryItemRecipeAsync(node.galleryItemId!).then((hit) => {
                      if (!hit?.hiddenRecipe?.prompt) return
                      addTextNode({
                        title: hit.title,
                        content: hit.hiddenRecipe.prompt,
                        pos: { x: node.x + width + 44, y: node.y },
                      })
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

      {/* 原地内嵌视频时间轴：仅悬停/选中/播放/已打点时浮现，兼顾零噪美学与实时语音打标 */}
      {!cullMedia && mediaUrl && node.kind === 'VIDEO' && !isTextDoc && (
        <VideoInlineScrubber
          nodeId={node.id}
          videoRef={videoRef}
          markInSec={node.markInSec}
          markOutSec={node.markOutSec}
          compact
        />
      )}

      {/* 图下无框极简注脚（仅无顶栏的纯视觉参考/底图/成图卡展示，绝对定位外挂不撑大盒模型） */}
      {framelessCaption && <div className="fc-node-caption">{framelessCaption}</div>}
    </div>
  )
}

export default memo(FramelessMediaNode)
