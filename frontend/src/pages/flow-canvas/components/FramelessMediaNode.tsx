import { memo, useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { getMaxAutoTextCardHeight, useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode } from '../types'
import { computeAspectBalancedBounds } from '../utils/worldGeometry'
import { getCachedVideoPoster, requestVideoPoster, type VideoPosterEntry } from '../utils/videoPosterCache'
import { findGalleryItemRecipeAsync } from '../utils/gallerySearch'
import { mediaAspect } from '../../workspace/mediaRatios'
import { getVaultPointerId } from '../utils/nodeDerivation'
import AudioInlinePlayer from './AudioInlinePlayer'
import DarkroomMarkdownView from './DarkroomMarkdownView'
import DarkroomTableEditor from './DarkroomTableEditor'
import NodeResizeCorners from './NodeResizeCorners'
import { isTableLikeNode } from '../utils/tableDataUtils'
import VideoInlineScrubber, { pauseNodeMedia } from './VideoInlineScrubber'
import {
  FlatAudioModIcon,
  FlatDocumentModIcon,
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
    updateTableData,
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
      updateTableData: s.updateTableData,
      pushUndo: s.pushUndo,
    })),
  )
  const {
    showIndexBadges,
    handleNum,
    candidateNum,
    isDanger,
    isSearchHit,
    recentEdit,
    clearNodeEdit,
    recordPointerHover,
    setFocusNodeId,
  } = useCanvasFlowStore(
    useShallow((s) => ({
      showIndexBadges: s.showIndexBadges,
      handleNum: s.stickyHandleByNodeId[node.id],
      candidateNum: s.candidateBadges[node.id],
      isDanger: s.dangerPreviewIds.includes(node.id),
      isSearchHit: s.searchHighlightIds.includes(node.id),
      recentEdit: s.recentNodeEdits[node.id],
      clearNodeEdit: s.clearNodeEdit,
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

  const nodeRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const vpDownRef = useRef<{ x: number; y: number } | null>(null)
  const titleInputRef = useRef<HTMLInputElement | null>(null)
  const nameDownRef = useRef<{ x: number; y: number } | null>(null)
  const editUndoPushedRef = useRef(false)
  const [scanAnim, setScanAnim] = useState(false)
  const [editTarget, setEditTarget] = useState<'title' | 'body' | null>(null)
  const editingText = editTarget !== null
  const [naturalAspect, setNaturalAspect] = useState<number | null>(null)
  const prevUrlRef = useRef(node.outputUrl)
  const [videoActive, setVideoActive] = useState(false)
  const autoPlayOnMountRef = useRef(false)
  const videoIdleTimerRef = useRef<number | null>(null)
  const [videoPoster, setVideoPoster] = useState<VideoPosterEntry | null>(() =>
    node.kind === 'VIDEO' && node.outputUrl ? getCachedVideoPoster(resolveMediaUrl(node.outputUrl)) : null,
  )

  useEffect(() => {
    if (!editTarget) return
    const onOutsideMouseDown = (ev: MouseEvent) => {
      const target = ev.target as Node | null
      if (!target) return
      if (editTarget === 'title') {
        if (titleInputRef.current?.contains(target)) return
        setEditTarget(null)
        editUndoPushedRef.current = false
        return
      }
      if (nodeRef.current?.contains(target)) return
      setEditTarget(null)
      editUndoPushedRef.current = false
    }
    window.addEventListener('mousedown', onOutsideMouseDown, true)
    return () => window.removeEventListener('mousedown', onOutsideMouseDown, true)
  }, [editTarget])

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
      setVideoActive(false)
    }
  }, [isOffscreen, node.id, node.kind])

  useEffect(() => {
    return () => {
      if (videoIdleTimerRef.current != null) {
        window.clearTimeout(videoIdleTimerRef.current)
        videoIdleTimerRef.current = null
      }
    }
  }, [])

  const vaultId = getVaultPointerId(node)
  const isTextDoc = node.kind === 'DOCUMENT'
  const mediaAspectRatio =
    naturalAspect || (node.params?.ratio ? mediaAspect(node.params.ratio) : 16 / 9)
  const balancedBounds = computeAspectBalancedBounds(mediaAspectRatio)
  const width =
    node.w ||
    (isTextDoc ? 360 : node.kind === 'AUDIO' ? (node.draft ? 340 : 380) : balancedBounds.defaultW)
  const mediaUrl = node.outputUrl
    ? resolveMediaUrl(node.outputUrl, node.kind === 'IMAGE' ? { w: 960, kind: 'image' } : undefined)
    : ''
  const cullMedia = isOffscreen && !selected && !isDragging

  useEffect(() => {
    if (node.kind !== 'VIDEO' || !mediaUrl || cullMedia) return
    let cancelled = false
    const cached = getCachedVideoPoster(mediaUrl)
    if (cached) {
      setVideoPoster(cached)
      if (cached.aspect > 0) setNaturalAspect(cached.aspect)
      if (cached.duration > 0 && node.mediaDurationSec !== cached.duration) {
        updateNode(node.id, { mediaDurationSec: cached.duration }, { skipUndo: true })
      }
      return
    }
    void requestVideoPoster(mediaUrl).then((entry) => {
      if (cancelled) return
      setVideoPoster(entry)
      if (entry.aspect > 0) setNaturalAspect(entry.aspect)
      if (entry.duration > 0 && node.mediaDurationSec !== entry.duration) {
        updateNode(node.id, { mediaDurationSec: entry.duration }, { skipUndo: true })
      }
    })
    return () => {
      cancelled = true
    }
  }, [node.kind, node.id, node.mediaDurationSec, mediaUrl, cullMedia, updateNode])

  const shouldMountLiveVideo =
    node.kind === 'VIDEO' && Boolean(mediaUrl) && !cullMedia && (videoActive || Boolean(videoPoster?.failed))

  useEffect(() => {
    if (!shouldMountLiveVideo || !autoPlayOnMountRef.current) return
    autoPlayOnMountRef.current = false
    const v = videoRef.current
    if (v && v.paused) {
      void v.play().catch(() => {})
    }
  }, [shouldMountLiveVideo])
  const isStructuredTable = isTextDoc && isTableLikeNode(node)
  const framelessCaption = !isTextDoc && node.kind !== 'AUDIO' ? (node.caption || '').trim() : ''
  const showTopHead = isTextDoc || !framelessCaption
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

  const hasGranularEdit = Boolean(
    recentEdit &&
      ((isStructuredTable && (recentEdit.changedCells?.length || recentEdit.addedRows?.length || recentEdit.changedRows?.length)) ||
        (isTextDoc && !isStructuredTable && recentEdit.prevText != null)),
  )

  return (
    <div
      ref={nodeRef}
      id={`fcnode_${node.id}`}
      data-nw={width}
      className={`fc-node ${selected ? 'is-selected' : ''} ${
        isDragging ? 'is-dragging' : ''
      } ${isDanger ? 'is-danger' : ''} ${isSearchHit ? 'is-search-hit' : ''} ${
        recentEdit && !hasGranularEdit ? 'is-recent-edit' : ''
      } ${
        isFramedPulse ? 'is-framed-pulse' : ''
      } ${
        wireHighlight === 'compat' ? 'is-wire-compat' : wireHighlight === 'dim' ? 'is-wire-dim' : ''
      }`}
      style={{
        width,
        transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
      }}
      onBlur={(e) => {
        if (!editingText) return
        const next = e.relatedTarget as Node | null
        if (!next || !nodeRef.current?.contains(next)) {
          setEditTarget(null)
          editUndoPushedRef.current = false
        }
      }}
      onMouseEnter={() => {
        recordPointerHover(node.id)
        setHoveredNodeId(node.id)
      }}
      onMouseLeave={() => setHoveredNodeId(null)}
      onMouseDown={(e) => {
        if (e.button !== 0) return
        if ((e.target as HTMLElement).closest('button, input, textarea, .fc-port-out, .fc-video-tl, .fc-video-mini-bar, .fc-audio-player')) return
        vpDownRef.current = { x: e.clientX, y: e.clientY }
        e.stopPropagation()
        e.preventDefault()
        setFocusNodeId(node.id)
        if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
        else {
          if (!selected) setSelectedIds([node.id])
          const st = useCanvasGraphStore.getState()
          if (st.expandedIds.length > 0) st.setExpandedIds([])
          for (const [nid, isOpen] of Object.entries(st.inputPanelOpen)) {
            if (isOpen) st.setInputPanelOpen(nid, false)
          }
        }
        onStartDragNode(node.id, e)
      }}
      onClick={(e) => {
        if (
          node.kind !== 'VIDEO' ||
          !mediaUrl ||
          (e.target as HTMLElement).closest('button, input, textarea, .fc-node-head, .fc-port-out, .fc-video-mini-bar')
        ) {
          vpDownRef.current = null
          return
        }
        const d = vpDownRef.current
        vpDownRef.current = null
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
        if (!shouldMountLiveVideo) {
          if (videoIdleTimerRef.current != null) {
            window.clearTimeout(videoIdleTimerRef.current)
            videoIdleTimerRef.current = null
          }
          autoPlayOnMountRef.current = true
          setVideoActive(true)
          return
        }
        const v = videoRef.current
        if (!v) return
        if (v.paused) void v.play().catch(() => {})
        else v.pause()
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
          setEditTarget('body')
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

      {/* 卡片上方外侧极简顶栏（彩色实心扁平模态图标 + 名称；文档节点同样外置，卡片内零标题栏） */}
      {showTopHead && (
        <div
          className="fc-node-head"
          onMouseDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest('button, input')) return
            e.stopPropagation()
            e.preventDefault()
            setFocusNodeId(node.id)
            if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
            else {
              if (!selected) setSelectedIds([node.id])
              const st = useCanvasGraphStore.getState()
              if (st.expandedIds.length > 0) st.setExpandedIds([])
              for (const [nid, isOpen] of Object.entries(st.inputPanelOpen)) {
                if (isOpen) st.setInputPanelOpen(nid, false)
              }
            }
            onStartDragNode(node.id, e)
          }}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button, input')) return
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
            <span
              className={`fc-node-mod-ico ${
                isTextDoc
                  ? 'is-doc'
                  : node.kind === 'VIDEO'
                    ? 'is-video'
                    : node.kind === 'AUDIO'
                      ? 'is-audio'
                      : 'is-image'
              }`}
              aria-hidden="true"
            >
              {isTextDoc ? (
                <FlatDocumentModIcon size={15} />
              ) : node.kind === 'VIDEO' ? (
                <FlatVideoModIcon size={15} />
              ) : node.kind === 'AUDIO' ? (
                <FlatAudioModIcon size={15} />
              ) : (
                <FlatImageModIcon size={15} />
              )}
            </span>
            {editTarget === 'title' ? (
              <input
                ref={titleInputRef}
                className="fc-node-title-input"
                autoFocus
                value={node.title}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onBlur={() => {
                  setEditTarget(null)
                  editUndoPushedRef.current = false
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' || e.key === 'Enter') {
                    e.stopPropagation()
                    setEditTarget(null)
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
              <span
                className="fc-node-name is-clickable"
                onMouseDown={(e) => {
                  if (e.button !== 0) return
                  nameDownRef.current = { x: e.clientX, y: e.clientY }
                }}
                onClick={(e) => {
                  const d = nameDownRef.current
                  nameDownRef.current = null
                  if (d && (Math.abs(e.clientX - d.x) > 4 || Math.abs(e.clientY - d.y) > 4)) return
                  e.stopPropagation()
                  setSelectedIds([node.id])
                  setFocusNodeId(node.id)
                  editUndoPushedRef.current = false
                  setEditTarget('title')
                }}
              >
                {node.title || (isTextDoc ? '无标题' : '未命名')}
              </span>
            )}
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
          minW={isTextDoc ? 240 : node.kind === 'AUDIO' ? 240 : balancedBounds.minW}
          maxW={isTextDoc ? 1100 : node.kind === 'AUDIO' ? 1100 : balancedBounds.maxW}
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
            className={`fc-text-card ${editingText ? 'is-editing' : ''} ${hasExplicitTextH ? 'is-sized' : ''}`}
            style={textCardStyle}
          >
            {showIndexBadges && handleNum != null && <span className="fc-handle-badge">#{handleNum}</span>}
            {isStructuredTable && node.tableData ? (
              <DarkroomTableEditor
                data={node.tableData}
                highlightedRows={recentEdit?.changedRows}
                addedRows={recentEdit?.addedRows}
                changedCells={recentEdit?.changedCells}
                highlightStamp={recentEdit?.at}
                onBeginEdit={() => {
                  clearNodeEdit(node.id)
                  pushUndo()
                }}
                onCommit={(nextData) => updateTableData(node.id, nextData, { skipUndo: true })}
              />
            ) : editTarget === 'body' ? (
              <textarea
                className="fc-text-editor"
                autoFocus
                value={textBody}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setEditTarget(null)
                    editUndoPushedRef.current = false
                  }
                }}
                placeholder="写下想法…"
                onChange={(e) => {
                  clearNodeEdit(node.id)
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
                  <DarkroomMarkdownView content={textBody} prevContent={recentEdit?.prevText} />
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
              shouldMountLiveVideo ? (
                <video
                  ref={videoRef}
                  className="fc-media"
                  src={mediaUrl}
                  poster={videoPoster?.posterUrl || undefined}
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  draggable={false}
                  onPlay={() => {
                    if (videoIdleTimerRef.current != null) {
                      window.clearTimeout(videoIdleTimerRef.current)
                      videoIdleTimerRef.current = null
                    }
                  }}
                  onPause={() => {
                    if (!videoPoster?.posterUrl) return
                    if (videoIdleTimerRef.current != null) window.clearTimeout(videoIdleTimerRef.current)
                    videoIdleTimerRef.current = window.setTimeout(() => {
                      videoIdleTimerRef.current = null
                      if (videoRef.current?.paused) setVideoActive(false)
                    }, 2400)
                  }}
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
              ) : videoPoster?.posterUrl ? (
                <img
                  className="fc-media"
                  src={videoPoster.posterUrl}
                  alt={node.title}
                  decoding="async"
                  draggable={false}
                />
              ) : (
                <div className="fc-placeholder" />
              )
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

            {/* 卡片内部底部极简发光进度条（仅挂载真视频后渲染，零外部高度） */}
            {shouldMountLiveVideo && (
              <VideoInlineScrubber
                nodeId={node.id}
                videoRef={videoRef}
                markInSec={node.markInSec}
                markOutSec={node.markOutSec}
                minimal
              />
            )}

            {mediaUrl && (node.kind === 'IMAGE' || node.kind === 'VIDEO') && (
              <button
                type="button"
                className="fc-node-preview-fab"
                title="大图预览"
                aria-label="大图预览"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  openHeroPreview(node.id)
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M13.8 4.2h3.4A2.6 2.6 0 0 1 19.8 6.8v3.4"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M10.2 19.8H6.8a2.6 2.6 0 0 1-2.6-2.6v-3.4"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}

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

      {/* 图下无框极简注脚（仅无顶栏的纯视觉参考/底图/成图卡展示，绝对定位外挂不撑大盒模型） */}
      {framelessCaption && <div className="fc-node-caption">{framelessCaption}</div>}
    </div>
  )
}

export default memo(FramelessMediaNode)
