/* ============================ 画布节点（Phase 4） ============================
   - 双击按类型分流（N51）：文本=就地编辑正文；图/视频/空占位=展开右栏（onOpenGenerator）
   - 预览走卡片「预览」图标 → 灯箱（N51/N52）；视频封面 = 浏览器原生首帧（不抽帧）
   - 生成三态挂在节点上（N42/N70）：generating=骨架转圈；failed=描红+「!」+三类文案+重试；
     媒体加载失败=灰底「内容已丢失」+按原参数重新生成（N46，仅指向 outputId 的节点）
   - 业务 kind 已收敛：仅分镜组（shot-group）带 #N 序号徽章；定稿星标常显（N44）
   - 节点标题常显（N67）；右端口可拖出参考线（N34），左端口只读 */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react'
import { Music2, Image as ImageIcon, Video as VideoIcon, Type as TypeIcon, Boxes, GripVertical, Eye, Play, Star, Clapperboard, AlertTriangle, RefreshCw } from 'lucide-react'

import { CANVAS_THEME } from './canvasTheme'
import type { CanvasNodeData, Position } from './canvasTypes'

type ResizeCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
const selectionBlue = '#8b5cf6'
const MIN_NODE_WIDTH = 160
const MIN_NODE_HEIGHT = 100
const MIN_GROUP_WIDTH = 240
const MIN_GROUP_HEIGHT = 200

/** 失败类型文案（与后端 JobFailureKind 一致；后端下发 label 时以它为准） */
const FAIL_TEXT: Record<string, string> = {
  TOKEN_INSUFFICIENT: '积分不足',
  BAD_REFERENCE: '参考素材不合格',
  CONTENT_REJECTED: '内容审核未通过',
  INVALID_PARAM: '参数超出范围',
  MODEL_UNAVAILABLE: '模型不可用',
  PLATFORM_UNAVAILABLE: '平台暂时不可用',
  UNKNOWN: '生成失败',
}

const failText = (metadata?: CanvasNodeData['metadata']) =>
  metadata?.genFailLabel || FAIL_TEXT[metadata?.genFailKind || 'UNKNOWN'] || '生成失败'

type CanvasNodeProps = {
  data: CanvasNodeData
  scale: number
  isSelected: boolean
  isRelated: boolean
  isConnectionTarget: boolean
  isConnecting: boolean
  showImageInfo: boolean
  /** group 节点的子节点数（角标显示） */
  groupChildCount?: number
  onMouseDown: (event: ReactMouseEvent, nodeId: string) => void
  onSelectCapture?: (event: ReactMouseEvent, nodeId: string) => void
  /** 右端口拖出参考线（N34：以本节点为参考生成目标） */
  onConnectStart: (event: ReactMouseEvent, nodeId: string, handleType: 'source' | 'target') => void
  onResize: (nodeId: string, width: number, height: number, position?: Position) => void
  onContentChange: (nodeId: string, content: string) => void
  onTitleChange: (nodeId: string, title: string) => void
  onContextMenu: (event: ReactMouseEvent, nodeId: string) => void
  /** 双击图/视频/空占位：展开右栏并把落点设为该节点（N51） */
  onOpenGenerator?: (nodeId: string) => void
  /** 卡片「预览」图标 → 灯箱（N51/N52） */
  onPreview?: (nodeId: string) => void
  /** 失败重试 / 内容丢失按原参数重新生成（N70/N46） */
  onRetryGenerate?: (nodeId: string) => void
}

export const CanvasNode = React.memo(function CanvasNode({
  data,
  scale,
  isSelected,
  isRelated,
  isConnectionTarget,
  isConnecting,
  showImageInfo,
  groupChildCount,
  onMouseDown,
  onSelectCapture,
  onConnectStart,
  onResize,
  onContentChange,
  onTitleChange,
  onContextMenu,
  onOpenGenerator,
  onPreview,
  onRetryGenerate,
}: CanvasNodeProps) {
  const [hovered, setHovered] = useState(false)
  const [isEditingContent, setIsEditingContent] = useState(false)
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(data.title || '')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const isGroup = data.type === 'group'
  const shotSpecChips = [
    data.metadata?.shotSize,
    data.metadata?.shotCameraMove,
    data.metadata?.shotDuration ? `${data.metadata.shotDuration}s` : null,
  ].filter(Boolean) as string[]
  const isShotGroup = isGroup && (Boolean(data.metadata?.shotId) || (data.metadata?.kind === 'shot-group' && data.metadata?.entityId != null))
  const isLocked = Boolean(data.locked)
  const hasMediaContent = data.type !== 'text' && data.type !== 'group' && Boolean(data.metadata?.content)
  const isActive = isConnectionTarget || isSelected
  const borderColor = isActive ? selectionBlue : isRelated ? CANVAS_THEME.node.muted : 'transparent'
  const genStatus = data.metadata?.genStatus
  const isGenerating = genStatus === 'generating' || data.metadata?.composeStatus === 'generating'
  const isFailed = genStatus === 'failed'
  const resizeHint =
    data.type === 'image' || data.type === 'video'
      ? '拖拽缩放（按住 Shift 自由拉伸）'
      : isGroup
        ? '拖拽调整分组框大小'
        : '拖拽缩放（按住 Shift 锁定比例）'

  const resizeRef = useRef({
    isResizing: false,
    corner: 'bottom-right' as ResizeCorner,
    startX: 0,
    startY: 0,
    startLeft: 0,
    startTop: 0,
    startWidth: 0,
    startHeight: 0,
    keepRatio: false,
    keepGroup: false,
    ratio: 1,
  })

  useEffect(() => setTitleDraft(data.title || ''), [data.title])

  useEffect(() => {
    if (!isEditingTitle) return
    titleInputRef.current?.focus()
    titleInputRef.current?.select()
  }, [isEditingTitle])

  const finishTitleEditing = useCallback(() => {
    const title = titleDraft.trim() || data.title || '未命名'
    setTitleDraft(title)
    setIsEditingTitle(false)
    if (title !== data.title) onTitleChange(data.id, title)
  }, [data.id, data.title, onTitleChange, titleDraft])

  useEffect(() => {
    if (!isEditingTitle) return
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && titleInputRef.current?.contains(target)) return
      finishTitleEditing()
    }
    window.addEventListener('pointerdown', handleOutsidePointerDown, true)
    return () => window.removeEventListener('pointerdown', handleOutsidePointerDown, true)
  }, [finishTitleEditing, isEditingTitle])

  useEffect(() => {
    if (!isEditingContent) return
    const textarea = textareaRef.current
    textarea?.focus()
    if (textarea) textarea.setSelectionRange(textarea.value.length, textarea.value.length)
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (textareaRef.current?.contains(target)) return
      setIsEditingContent(false)
    }
    window.addEventListener('pointerdown', handleOutsidePointerDown, true)
    return () => window.removeEventListener('pointerdown', handleOutsidePointerDown, true)
  }, [isEditingContent])

  /* ---------- 四角缩放（选中/hover 显示手柄；图片/视频默认锁比，按住 Shift 自由拉伸） ---------- */
  const handleResizeMove = useCallback(
    (event: MouseEvent) => {
      if (!resizeRef.current.isResizing) return
      const dx = (event.clientX - resizeRef.current.startX) / scale
      const dy = (event.clientY - resizeRef.current.startY) / scale
      const startRight = resizeRef.current.startLeft + resizeRef.current.startWidth
      const startBottom = resizeRef.current.startTop + resizeRef.current.startHeight
      const fromLeft = resizeRef.current.corner.includes('left')
      const fromTop = resizeRef.current.corner.includes('top')
      const minW = resizeRef.current.keepGroup ? MIN_GROUP_WIDTH : MIN_NODE_WIDTH
      const minH = resizeRef.current.keepGroup ? MIN_GROUP_HEIGHT : MIN_NODE_HEIGHT
      let width = Math.max(minW, resizeRef.current.startWidth + (fromLeft ? -dx : dx))
      let height = Math.max(minH, resizeRef.current.startHeight + (fromTop ? -dy : dy))
      /* Shift 反转默认比例策略 */
      const lockRatio = resizeRef.current.keepRatio ? !event.shiftKey : event.shiftKey && !resizeRef.current.keepGroup
      if (lockRatio) {
        const ratio = resizeRef.current.ratio
        if (Math.abs(dx) >= Math.abs(dy)) height = width / ratio
        else width = height * ratio
        if (height < MIN_NODE_HEIGHT) {
          height = MIN_NODE_HEIGHT
          width = height * ratio
        }
        if (width < MIN_NODE_WIDTH) {
          width = MIN_NODE_WIDTH
          height = width / ratio
        }
      }
      onResize(data.id, width, height, {
        x: fromLeft ? startRight - width : resizeRef.current.startLeft,
        y: fromTop ? startBottom - height : resizeRef.current.startTop,
      })
    },
    [data.id, onResize, scale],
  )

  /* 稳定监听层：onResize 每次父组件渲染都是新引用，若直接注册 handleResizeMove，
     父重渲染会触发下方 effect 的 cleanup，把正在生效的 window 监听移除（表现为缩放卡滞）。
     故统一注册引用不变的 wrapper，经 ref 中转最新回调。 */
  const latestResize = useRef({
    move: (() => {}) as (event: MouseEvent) => void,
    up: (() => {}) as () => void,
  })
  latestResize.current.move = handleResizeMove
  const stableResizeMove = useCallback((event: MouseEvent) => latestResize.current.move(event), [])
  const stableResizeUp = useCallback(() => latestResize.current.up(), [])

  const handleResizeUp = useCallback(() => {
    resizeRef.current.isResizing = false
    window.removeEventListener('mousemove', stableResizeMove)
    window.removeEventListener('mouseup', stableResizeUp)
  }, [stableResizeMove, stableResizeUp])
  latestResize.current.up = handleResizeUp

  const handleResizeMouseDown = (event: ReactMouseEvent, corner: ResizeCorner) => {
    if (isLocked) return
    event.stopPropagation()
    event.preventDefault()
    resizeRef.current = {
      isResizing: true,
      corner,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: data.position.x,
      startTop: data.position.y,
      startWidth: data.width,
      startHeight: data.height,
      keepRatio: data.type === 'image' || data.type === 'video',
      keepGroup: data.type === 'group',
      ratio: (data.metadata?.naturalWidth || data.width) / (data.metadata?.naturalHeight || data.height || 1),
    }
    window.addEventListener('mousemove', stableResizeMove)
    window.addEventListener('mouseup', stableResizeUp)
  }

  useEffect(
    () => () => {
      window.removeEventListener('mousemove', stableResizeMove)
      window.removeEventListener('mouseup', stableResizeUp)
    },
    [stableResizeMove, stableResizeUp],
  )

  return (
    <div
      data-node-id={data.id}
      style={{
        position: 'absolute',
        transform: `translate(${data.position.x}px, ${data.position.y}px)`,
        width: data.width,
        height: data.height,
        zIndex: isSelected ? 1000 : isGroup ? 1 : 10 + (data.zOrder ?? 0),
        contain: 'layout style',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onMouseDownCapture={(event) => onSelectCapture?.(event, data.id)}
      onContextMenu={(event) => onContextMenu(event, data.id)}
    >
      {/* 分组节点：虚线框 + 半透明底 + 内嵌标题与子节点数 */}
      {isGroup ? (
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            borderRadius: 20,
            border: `2px ${isSelected ? 'solid' : 'dashed'} ${isSelected ? selectionBlue : isShotGroup ? 'rgba(56,189,248,0.5)' : 'rgba(139,92,246,0.45)'}`,
            background: isShotGroup ? 'rgba(56,189,248,0.05)' : 'rgba(139,92,246,0.06)',
            transition: 'background 200ms ease, border-color 200ms ease',
            cursor: isLocked ? 'default' : 'move',
          }}
          onMouseDown={(event) => onMouseDown(event, data.id)}
        >
          <div
            style={{ position: 'absolute', left: 12, top: -32, zIndex: 55, display: 'flex', alignItems: 'center', gap: 8, maxWidth: 'calc(100% + 120px)' }}
            onMouseDown={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {/* 分镜组序号徽章 #N（N32：顺序只在序号上体现，无组间箭头） */}
            {isShotGroup && (
              <span
                style={{
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                  borderRadius: 999,
                  border: '1px solid rgba(56,189,248,0.5)',
                  background: 'rgba(56,189,248,0.14)',
                  padding: '1px 8px',
                  fontSize: 11,
                  fontWeight: 700,
                  lineHeight: '16px',
                  color: '#7dd3fc',
                }}
              >
                <Clapperboard size={10} />
                {(data.metadata?.shotIndex ?? 0) + 1}
              </span>
            )}
            {isEditingTitle ? (
              <input
                ref={titleInputRef}
                value={titleDraft}
                maxLength={64}
                style={{
                  height: 22,
                  maxWidth: 260,
                  border: 'none',
                  borderBottom: `1px dashed ${CANVAS_THEME.node.muted}`,
                  background: 'transparent',
                  padding: 0,
                  fontSize: 15,
                  fontWeight: 600,
                  color: CANVAS_THEME.node.text,
                  outline: 'none',
                }}
                onChange={(event) => setTitleDraft(event.target.value)}
                onBlur={finishTitleEditing}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') finishTitleEditing()
                  if (event.key === 'Escape') {
                    setTitleDraft(data.title || '')
                    setIsEditingTitle(false)
                  }
                }}
              />
            ) : (
              <button
                type="button"
                title={isShotGroup ? '双击重命名（= 分镜标题）' : '双击重命名分组'}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  maxWidth: '100%',
                  overflow: 'hidden',
                  border: 'none',
                  padding: '2px 0',
                  background: 'transparent',
                  fontSize: 15,
                  fontWeight: 600,
                  color: isShotGroup ? 'rgba(125,211,252,0.9)' : 'rgba(139,92,246,0.85)',
                  cursor: 'text',
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation()
                  setIsEditingTitle(true)
                }}
              >
                {isShotGroup ? <Clapperboard size={14} style={{ flexShrink: 0 }} /> : <Boxes size={14} style={{ flexShrink: 0 }} />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{data.title || '分组'}</span>
              </button>
            )}
            {/* 分镜专业参数徽章：景别 / 运镜 / 设计时长（数据来自分镜组 metadata） */}
            {isShotGroup && shotSpecChips.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                {shotSpecChips.map((chip) => (
                  <span
                    key={chip}
                    style={{
                      borderRadius: 6,
                      border: '1px solid rgba(56,189,248,0.28)',
                      background: 'rgba(56,189,248,0.10)',
                      padding: '0 6px',
                      fontSize: 10,
                      fontWeight: 600,
                      lineHeight: '16px',
                      color: '#7dd3fc',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {chip}
                  </span>
                ))}
              </div>
            )}
            {/* 组内定稿星标（该组已有定稿视频时显示） */}
            {isShotGroup && data.metadata?.isFinal && (
              <span title="已有定稿视频" style={{ display: 'flex', alignItems: 'center', color: '#fbbf24', flexShrink: 0 }}>
                <Star size={13} fill="#fbbf24" />
              </span>
            )}
            {!isShotGroup && (
              <span
                style={{
                  flexShrink: 0,
                  borderRadius: 999,
                  border: '1px solid rgba(139,92,246,0.35)',
                  padding: '1px 8px',
                  fontSize: 11,
                  fontWeight: 600,
                  lineHeight: '16px',
                  color: 'rgba(139,92,246,0.9)',
                }}
              >
                {groupChildCount ?? 0}
              </span>
            )}
          </div>
          {/* 需求1：分组框四角缩放手柄（选中/悬停显示，自由拖拽不锁比例） */}
          {!isLocked && (
            <>
              <ResizeHandle corner="top-left" visible={isSelected || hovered} scale={scale} hint={resizeHint} onMouseDown={handleResizeMouseDown} />
              <ResizeHandle corner="top-right" visible={isSelected || hovered} scale={scale} hint={resizeHint} onMouseDown={handleResizeMouseDown} />
              <ResizeHandle corner="bottom-left" visible={isSelected || hovered} scale={scale} hint={resizeHint} onMouseDown={handleResizeMouseDown} />
              <ResizeHandle corner="bottom-right" visible={isSelected || hovered} scale={scale} hint={resizeHint} onMouseDown={handleResizeMouseDown} />
            </>
          )}
        </div>
      ) : (
        <>
          {/* 节点标题（N67：常显；双击重命名） */}
          <div
            style={{ position: 'absolute', left: 12, top: -26, zIndex: 65, maxWidth: 'calc(100% - 24px)', opacity: isEditingTitle || hovered || isSelected ? 1 : 0.7, transition: 'opacity 150ms ease' }}
            onMouseDown={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {isEditingTitle ? (
              <input
                ref={titleInputRef}
                value={titleDraft}
                maxLength={64}
                style={{
                  height: 22,
                  maxWidth: '100%',
                  border: 'none',
                  borderBottom: `1px dashed ${CANVAS_THEME.node.muted}`,
                  background: 'transparent',
                  paddingLeft: 0,
                  paddingRight: 0,
                  fontSize: 14,
                  fontWeight: 500,
                  color: CANVAS_THEME.node.text,
                  outline: 'none',
                }}
                onChange={(event) => setTitleDraft(event.target.value)}
                onBlur={finishTitleEditing}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') finishTitleEditing()
                  if (event.key === 'Escape') {
                    setTitleDraft(data.title || '')
                    setIsEditingTitle(false)
                  }
                }}
              />
            ) : (
              <button
                type="button"
                title="双击重命名"
                style={{
                  display: 'block',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  border: 'none',
                  borderBottom: '1px dashed transparent',
                  padding: '2px 0',
                  background: 'transparent',
                  fontSize: 14,
                  fontWeight: 500,
                  color: CANVAS_THEME.node.text,
                  cursor: 'text',
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation()
                  setIsEditingTitle(true)
                }}
              >
                {data.title || '未命名'}
              </button>
            )}
          </div>

          {/* 节点主体 */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              borderRadius: 18,
              border: `2px solid ${isFailed ? '#f87171' : hasMediaContent ? borderColor : isActive ? selectionBlue : isRelated ? CANVAS_THEME.node.muted : CANVAS_THEME.node.stroke}`,
              background: hasMediaContent ? 'transparent' : CANVAS_THEME.node.fill,
              boxShadow: isActive ? `0 0 0 1px ${selectionBlue}55` : isRelated ? `0 0 0 1px ${CANVAS_THEME.node.muted}55, 0 18px 48px rgba(0,0,0,.25)` : undefined,
              transition: 'box-shadow 200ms ease',
              opacity: isLocked ? 0.88 : 1,
            }}
            onMouseDown={(event) => onMouseDown(event, data.id)}
            onDoubleClick={(event) => {
              /* N51 双击分流：文本 = 就地编辑正文；图/视频/空占位 = 展开右栏 */
              event.stopPropagation()
              if (data.type === 'text') {
                setIsEditingContent(true)
              } else {
                onOpenGenerator?.(data.id)
              }
            }}
          >
            <div
              style={{
                position: 'relative',
                display: 'flex',
                width: '100%',
                height: '100%',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 'inherit',
                overflow: 'hidden',
                background: hasMediaContent ? 'transparent' : CANVAS_THEME.node.fill,
              }}
            >
              <NodeContent
                node={data}
                isEditingContent={isEditingContent}
                textareaRef={textareaRef}
                onContentChange={onContentChange}
                onStopEditing={() => setIsEditingContent(false)}
                onRetryGenerate={onRetryGenerate}
                onPreview={onPreview}
              />
            </div>

            {/* 生成中骨架遮罩（N42：转圈 + 进度文字） */}
            {isGenerating && (
              <div style={{ position: 'absolute', inset: 0, zIndex: 60, borderRadius: 'inherit', background: 'rgba(16,16,19,0.82)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, backdropFilter: 'blur(2px)' }}>
                <div style={{ width: 34, height: 34, border: `2px solid rgba(139,92,246,0.25)`, borderTopColor: '#8b5cf6', borderRadius: '50%', animation: 'canvas-spin 0.8s linear infinite' }} />
                <span style={{ fontSize: 11, color: CANVAS_THEME.toolbar.activeText, letterSpacing: 1 }}>
                  {data.metadata?.composeJobId ? '正在拼接成片…' : '生成中…'}
                </span>
              </div>
            )}

            {/* 失败态角标 + 重试（N70：三类文案统一描红，都保留重试） */}
            {isFailed && (
              <>
                <div
                  title={failText(data.metadata)}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: 8,
                    zIndex: 66,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 24,
                    height: 24,
                    borderRadius: 999,
                    background: 'rgba(127,29,29,0.85)',
                    border: '1px solid rgba(248,113,113,0.6)',
                    color: '#fca5a5',
                    pointerEvents: 'none',
                  }}
                >
                  <AlertTriangle size={13} />
                </div>
                <button
                  onMouseDown={(event) => event.stopPropagation()}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation()
                    onRetryGenerate?.(data.id)
                  }}
                  style={{
                    position: 'absolute',
                    left: 10,
                    bottom: 10,
                    zIndex: 66,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 12px',
                    borderRadius: 999,
                    border: '1px solid rgba(248,113,113,0.55)',
                    background: 'rgba(127,29,29,0.65)',
                    color: '#fecaca',
                    fontSize: 11,
                    fontWeight: 600,
                    lineHeight: '18px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <RefreshCw size={11} />
                  重试
                </button>
                <div style={{ position: 'absolute', left: 0, right: 0, bottom: 40, zIndex: 66, textAlign: 'center', fontSize: 11, color: '#fca5a5', pointerEvents: 'none', padding: '0 8px' }}>
                  {failText(data.metadata)}
                </div>
              </>
            )}

            {/* 定稿星标（常显，N44：仅视频产出） */}
            {data.metadata?.isFinal && (
              <div
                title="定稿视频"
                style={{
                  position: 'absolute',
                  right: 10,
                  top: 10,
                  zIndex: 65,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 26,
                  height: 26,
                  borderRadius: 999,
                  background: 'rgba(120,53,15,0.75)',
                  border: '1px solid rgba(251,191,36,0.6)',
                  color: '#fbbf24',
                  pointerEvents: 'none',
                }}
              >
                <Star size={14} fill="#fbbf24" />
              </div>
            )}

            {/* 卡片「预览」图标（N51：看大图/播放走灯箱，不占双击） */}
            {hasMediaContent && (hovered || isSelected) && (
              <button
                title={data.type === 'video' ? '播放（灯箱）' : '查看大图（灯箱）'}
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation()
                  onPreview?.(data.id)
                }}
                style={{
                  position: 'absolute',
                  bottom: 8,
                  right: 8,
                  zIndex: 70,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  border: `1px solid ${CANVAS_THEME.node.stroke}`,
                  background: 'rgba(20,16,26,0.82)',
                  color: CANVAS_THEME.node.text,
                  cursor: 'pointer',
                  backdropFilter: 'blur(6px)',
                }}
              >
                <Eye size={14} />
              </button>
            )}

            {/* 图片信息条 */}
            {showImageInfo && data.type === 'image' && data.metadata?.content ? <ImageInfoBar node={data} /> : null}

            {/* 拖到 Agent 参考条的手柄（带 fileRef 的图/视频节点） */}
            {(data.type === 'image' || data.type === 'video') && data.metadata?.fileRef && (hovered || isSelected) && (
              <div
                draggable
                title="拖到右侧生成栏的参考条，或拖到画布其他节点建立参考线"
                onMouseDown={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onDragStart={(event) => {
                  event.stopPropagation()
                  event.dataTransfer.setData('application/x-canvas-ref', String(data.metadata?.fileRef))
                  event.dataTransfer.setData('application/x-canvas-node', String(data.id))
                  event.dataTransfer.effectAllowed = 'copy'
                }}
                style={{
                  position: 'absolute',
                  top: 8,
                  right: 8,
                  zIndex: 70,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '3px 8px',
                  borderRadius: 999,
                  border: `1px solid ${CANVAS_THEME.node.stroke}`,
                  background: 'rgba(20,16,26,0.82)',
                  color: CANVAS_THEME.node.text,
                  fontSize: 10,
                  lineHeight: '14px',
                  cursor: 'grab',
                  userSelect: 'none',
                  backdropFilter: 'blur(6px)',
                }}
              >
                <GripVertical size={11} style={{ opacity: 0.7 }} />
                参考
              </div>
            )}
          </div>

          {/* 四角缩放手柄（选中/悬停显示；图片/视频 Shift 自由拉伸） */}
          {!isLocked && (
            <>
              <ResizeHandle corner="top-left" visible={isSelected || hovered} scale={scale} hint={resizeHint} onMouseDown={handleResizeMouseDown} />
              <ResizeHandle corner="top-right" visible={isSelected || hovered} scale={scale} hint={resizeHint} onMouseDown={handleResizeMouseDown} />
              <ResizeHandle corner="bottom-left" visible={isSelected || hovered} scale={scale} hint={resizeHint} onMouseDown={handleResizeMouseDown} />
              <ResizeHandle corner="bottom-right" visible={isSelected || hovered} scale={scale} hint={resizeHint} onMouseDown={handleResizeMouseDown} />
            </>
          )}

          {/* 连接手柄：右=可拖出参考线（source）；左=只读被参考指示（N34） */}
          <ConnectionHandleDot side="left" visible={hovered || isSelected || isConnecting} readOnly />
          <ConnectionHandleDot side="right" visible={hovered || isSelected || isConnecting} onMouseDown={(event) => onConnectStart(event, data.id, 'source')} />
        </>
      )}
    </div>
  )
})

/* ============================ 内容渲染 ============================ */

function NodeContent({
  node,
  isEditingContent,
  textareaRef,
  onContentChange,
  onStopEditing,
  onRetryGenerate,
  onPreview,
}: {
  node: CanvasNodeData
  isEditingContent: boolean
  textareaRef: React.RefObject<HTMLTextAreaElement>
  onContentChange: (nodeId: string, content: string) => void
  onStopEditing: () => void
  onRetryGenerate?: (nodeId: string) => void
  onPreview?: (nodeId: string) => void
}) {
  switch (node.type) {
    case 'text':
      return <TextContent node={node} isEditingContent={isEditingContent} textareaRef={textareaRef} onContentChange={onContentChange} onStopEditing={onStopEditing} />
    case 'image':
      return <ImageNodeContent node={node} onRetryGenerate={onRetryGenerate} />
    case 'video':
      return <VideoNodeContent node={node} onRetryGenerate={onRetryGenerate} onPreview={onPreview} />
    case 'audio':
      return <AudioNodeContent node={node} />
    default:
      return null
  }
}

function TextContent({
  node,
  isEditingContent,
  textareaRef,
  onContentChange,
  onStopEditing,
}: {
  node: CanvasNodeData
  isEditingContent: boolean
  textareaRef: React.RefObject<HTMLTextAreaElement>
  onContentChange: (nodeId: string, content: string) => void
  onStopEditing: () => void
}) {
  const fontSize = node.metadata?.fontSize || 14
  const content = node.metadata?.content || ''
  const textStyle: CSSProperties = { fontSize: `${fontSize}px`, lineHeight: `${Math.round(fontSize * 1.65)}px`, color: CANVAS_THEME.node.text, boxSizing: 'border-box' }

  if (isEditingContent) {
    return (
      <textarea
        ref={textareaRef}
        value={content}
        style={{ ...textStyle, display: 'block', width: '100%', height: '100%', resize: 'none', border: 'none', background: 'transparent', margin: 0, outline: 'none', fontFamily: 'inherit', padding: 16, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
        onChange={(event) => onContentChange(node.id, event.target.value)}
        onBlur={onStopEditing}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onStopEditing()
        }}
        onMouseDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        onWheel={(event) => event.stopPropagation()}
      />
    )
  }
  if (content) {
    return (
      <div style={{ ...textStyle, display: 'block', width: '100%', height: '100%', overflowY: 'auto', padding: 16, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }} onWheel={(event) => event.stopPropagation()}>
        {content}
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: 16, color: CANVAS_THEME.node.placeholder }}>
      <TypeIcon size={26} style={{ opacity: 0.35 }} />
      <span style={{ fontSize: 12 }}>双击编辑正文</span>
    </div>
  )
}

/** 媒体加载失败 → 「内容已丢失」灰底占位 + 按原参数重新生成（N46；导入节点不参与判定 → 普通占位） */
function MissingContent({ node, onRetryGenerate }: { node: CanvasNodeData; onRetryGenerate?: (nodeId: string) => void }) {
  const imported = Boolean(node.metadata?.importedFrom)
  if (imported || !node.metadata?.outputId) {
    /* 导入节点 / 无产出指向：仅文件读不到，给普通占位（可重新上传/删除），不叫"内容已丢失" */
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, width: '100%', height: '100%', color: CANVAS_THEME.node.placeholder }}>
        {node.type === 'video' ? <VideoIcon size={26} style={{ opacity: 0.35 }} /> : <ImageIcon size={26} style={{ opacity: 0.35 }} />}
        <span style={{ fontSize: 11 }}>内容不可用（可删除后重新导入）</span>
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, width: '100%', height: '100%', color: CANVAS_THEME.node.placeholder, padding: 12 }}>
      <ImageIcon size={24} style={{ opacity: 0.3 }} />
      <span style={{ fontSize: 11 }}>内容已丢失</span>
      <button
        onMouseDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          onRetryGenerate?.(node.id)
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          padding: '4px 12px',
          borderRadius: 999,
          border: '1px solid rgba(139,92,246,0.5)',
          background: 'rgba(91,33,182,0.5)',
          color: CANVAS_THEME.toolbar.activeText,
          fontSize: 11,
          fontWeight: 600,
          lineHeight: '18px',
          cursor: 'pointer',
        }}
      >
        <RefreshCw size={11} />
        按原参数重新生成
      </button>
    </div>
  )
}

function ImageNodeContent({ node, onRetryGenerate }: { node: CanvasNodeData; onRetryGenerate?: (nodeId: string) => void }) {
  const [loadFailed, setLoadFailed] = useState(false)
  useEffect(() => setLoadFailed(false), [node.metadata?.content])
  if (!node.metadata?.content || loadFailed) {
    if (loadFailed) return <MissingContent node={node} onRetryGenerate={onRetryGenerate} />
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, width: '100%', height: '100%', color: CANVAS_THEME.node.placeholder }}>
        <div style={{ display: 'flex', width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 14, background: CANVAS_THEME.toolbar.itemHover }}>
          <ImageIcon size={24} style={{ opacity: 0.3 }} />
        </div>
        <span style={{ fontSize: 10, letterSpacing: '0.18em', opacity: 0.5 }}>空图片节点 · 双击生成</span>
      </div>
    )
  }
  return (
    <img
      src={node.metadata.content}
      alt={node.title}
      draggable={false}
      onError={() => setLoadFailed(true)}
      onDragStart={(event) => event.preventDefault()}
      style={{ pointerEvents: 'none', display: 'block', width: '100%', height: '100%', objectFit: 'contain', userSelect: 'none' }}
    />
  )
}

function VideoNodeContent({
  node,
  onRetryGenerate,
  onPreview,
}: {
  node: CanvasNodeData
  onRetryGenerate?: (nodeId: string) => void
  onPreview?: (nodeId: string) => void
}) {
  const [loadFailed, setLoadFailed] = useState(false)
  const downRef = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => setLoadFailed(false), [node.metadata?.content])
  if (!node.metadata?.content || loadFailed) {
    if (loadFailed) return <MissingContent node={node} onRetryGenerate={onRetryGenerate} />
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, width: '100%', height: '100%', color: CANVAS_THEME.node.placeholder }}>
        <VideoIcon size={26} style={{ opacity: 0.35 }} />
        <span style={{ fontSize: 11 }}>空视频节点 · 双击生成</span>
      </div>
    )
  }
  /* N52：封面 = 浏览器原生首帧（preload=metadata + muted），画布内不播放；
     点击封面直接走灯箱播放（N51），不必先悬停找「预览」小眼睛 */
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: '#000', borderRadius: 16, overflow: 'hidden' }}>
      <video
        src={node.metadata.content}
        preload="metadata"
        muted
        playsInline
        onError={() => setLoadFailed(true)}
        style={{ pointerEvents: 'none', display: 'block', width: '100%', height: '100%', objectFit: 'contain' }}
      />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', color: 'rgba(255,255,255,0.85)' }}>
        <Play size={30} fill="rgba(255,255,255,0.85)" style={{ filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.6))' }} />
      </div>
      {/* 单击封面即播放（用 pointerdown/up 位移判定，拖动节点不会被当成点击） */}
      <div
        role="button"
        title="点击预览播放"
        onPointerDown={(event) => {
          downRef.current = { x: event.clientX, y: event.clientY }
        }}
        onPointerUp={(event) => {
          const down = downRef.current
          downRef.current = null
          if (!down) return
          if (Math.abs(event.clientX - down.x) > 4 || Math.abs(event.clientY - down.y) > 4) return
          event.stopPropagation()
          onPreview?.(node.id)
        }}
        style={{ position: 'absolute', inset: 0, cursor: 'pointer' }}
      />
    </div>
  )
}

function AudioNodeContent({ node }: { node: CanvasNodeData }) {
  if (!node.metadata?.content) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, width: '100%', height: '100%', color: CANVAS_THEME.node.placeholder }}>
        <Music2 size={26} style={{ opacity: 0.35 }} />
        <span style={{ fontSize: 12 }}>拖入或上传音频</span>
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12, width: '100%', height: '100%', padding: '0 16px', color: CANVAS_THEME.node.text }}>
      <div style={{ display: 'flex', minWidth: 0, alignItems: 'center', gap: 8, fontSize: 13, opacity: 0.7 }}>
        <Music2 size={16} style={{ flexShrink: 0 }} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>音频</span>
      </div>
      <audio src={node.metadata.content} controls style={{ width: '100%' }} data-canvas-no-zoom />
    </div>
  )
}

function ImageInfoBar({ node }: { node: CanvasNodeData }) {
  const width = Math.round(node.metadata?.naturalWidth || node.width)
  const height = Math.round(node.metadata?.naturalHeight || node.height)
  const bytes = node.metadata?.bytes || 0
  const sizeText = bytes ? (bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`) : ''
  return (
    <div style={{ position: 'absolute', bottom: 10, right: 10, zIndex: 40, maxWidth: 'calc(100% - 24px)', pointerEvents: 'none' }}>
      <span style={{ display: 'inline-block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', borderRadius: 6, background: 'rgba(0,0,0,0.55)', padding: '4px 8px', fontSize: 11, fontWeight: 500, lineHeight: 1, color: '#fff' }}>
        {width} x {height}
        {sizeText ? ` · ${sizeText}` : ''}
      </span>
    </div>
  )
}

/* ============================ 手柄 ============================ */

const RESIZE_CORNER_STYLE: Record<ResizeCorner, React.CSSProperties> = {
  'top-left': { left: -14, top: -14, cursor: 'nwse-resize' },
  'top-right': { right: -14, top: -14, cursor: 'nesw-resize' },
  'bottom-left': { left: -14, bottom: -14, cursor: 'nesw-resize' },
  'bottom-right': { right: -14, bottom: -14, cursor: 'nwse-resize' },
}

/** 四角缩放手柄：热区 28px + 视觉方块（按画布缩放反向补偿，保持屏幕恒定大小） */
function ResizeHandle({
  corner,
  visible,
  scale,
  hint,
  onMouseDown,
}: {
  corner: ResizeCorner
  visible: boolean
  scale: number
  hint: string
  onMouseDown: (event: ReactMouseEvent, corner: ResizeCorner) => void
}) {
  const s = 1 / Math.max(scale, 0.01)
  return (
    <div
      title={hint}
      style={{ position: 'absolute', zIndex: 50, width: 28, height: 28, ...RESIZE_CORNER_STYLE[corner], display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onMouseDown={(event) => onMouseDown(event, corner)}
    >
      <div
        style={{
          width: 9 * s,
          height: 9 * s,
          borderRadius: 2.5 * s,
          background: '#ffffff',
          border: `${Math.max(1.2 * s, 1)}px solid #8b5cf6`,
          boxShadow: `0 ${1.5 * s}px ${4 * s}px rgba(0,0,0,.35)`,
          opacity: visible ? 1 : 0,
          transform: visible ? 'scale(1)' : 'scale(0.4)',
          transition: 'opacity 120ms ease, transform 120ms ease',
        }}
      />
    </div>
  )
}

/** 连接手柄：右侧 = 可拖出参考线（source）；左侧 = 只读被参考指示（N34，不可拖） */
function ConnectionHandleDot({
  side,
  visible,
  readOnly,
  onMouseDown,
}: {
  side: 'left' | 'right'
  visible: boolean
  readOnly?: boolean
  onMouseDown?: (event: ReactMouseEvent) => void
}) {
  return (
    <div
      title={readOnly ? '被参考（只读，线由生成记录自动推导）' : '拖出参考线：以本节点为参考生成目标'}
      style={{
        position: 'absolute',
        top: '50%',
        zIndex: 30,
        width: 48,
        height: 48,
        marginTop: -24,
        left: side === 'left' ? -24 : undefined,
        right: side === 'right' ? -24 : undefined,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: readOnly ? 'default' : 'crosshair',
        transition: 'opacity 150ms ease',
        opacity: visible ? 1 : 0,
        pointerEvents: visible && !readOnly ? 'auto' : 'none',
      }}
      onMouseDown={onMouseDown}
    >
      <div
        style={{
          width: 12,
          height: 12,
          borderRadius: '50%',
          border: `2px solid ${readOnly ? 'rgba(56,189,248,0.6)' : CANVAS_THEME.node.muted}`,
          background: CANVAS_THEME.node.panel,
          transition: 'transform 120ms ease',
        }}
        onMouseEnter={(event) => {
          if (!readOnly) (event.currentTarget as HTMLDivElement).style.transform = 'scale(1.25)'
        }}
        onMouseLeave={(event) => {
          if (!readOnly) (event.currentTarget as HTMLDivElement).style.transform = 'scale(1)'
        }}
      />
    </div>
  )
}
