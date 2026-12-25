import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import {
  Box,
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  Info,
  Loader2,
  Music,
  Pencil,
  Save,
  Upload,
  X,
} from 'lucide-react'
import { useWorkspaceStore } from './workspaceStore'
import { getPrimaryTake } from './types'
import type { PreviewNodeCardData } from './agentTypes'
import {
  CustomizeToolbarModal,
  DoodleEditModal,
  MultiAngleModal,
  PreviewEditCapsule,
  QuickCanvasEditModal,
  UpscaleModal,
  loadToolbarConfig,
  saveToolbarConfig,
  type EditToolId,
  type ToolbarConfig,
} from './PreviewEditModals'

function renderSafeMd(md: string): string {
  const html = marked.parse(md || '', { async: false, breaks: true }) as string
  return DOMPurify.sanitize(html)
}

function parseAspectRatio(raw?: string | null): { w: number; h: number } | null {
  if (!raw) return null
  const s = String(raw).trim().toUpperCase().replace(/^RATIO_/, '').replace(/_/g, ':')
  const m = s.match(/^(\d+(?:\.\d+)?)\s*[:/xX]\s*(\d+(?:\.\d+)?)$/)
  if (!m) return null
  const w = Number(m[1])
  const h = Number(m[2])
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null
  return { w, h }
}

type ActivePopover = null | 'info' | 'versions'

/**
 * 融合 Agent 顶舱内的极简资源预览器：
 * - 每个资源画面左上角悬浮独立的「资源信息与配方」按钮（绑定具体资源）
 * - 底部居中悬浮「编辑胶囊」（并在全屏 Portal 灯箱内复用，永不被遮挡）
 */
export default function PreviewCardInChat({
  card,
  slotLabel,
  isSlotActive = true,
  onSelectSlot,
  onSlotMetrics,
  onDispatchEditPrompt,
}: {
  card: PreviewNodeCardData
  slotLabel?: 'A' | 'B'
  isSlotActive?: boolean
  onSelectSlot?: () => void
  onSlotMetrics?: (metrics: { width?: number; aspectRatio?: string; height?: number } | null) => void
  onDispatchEditPrompt?: (prompt: string) => void
}) {
  const navigate = useNavigate()
  const {
    projectId,
    nodes,
    setFavoriteTake,
    updateNode,
    createNode,
    uploadMediaFiles,
    addNodesToChat,
    openConfirm,
  } = useWorkspaceStore()

  const node = useMemo(() => nodes.find((n) => n.id === card.nodeId) ?? null, [nodes, card.nodeId])

  const [selectedTakeId, setSelectedTakeId] = useState<string | null>(card.takeId ?? null)
  const [popover, setPopover] = useState<ActivePopover>(null)
  const [docEditMode, setDocEditMode] = useState(false)
  const [docDraft, setDocDraft] = useState('')
  const [copied, setCopied] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [descDraft, setDescDraft] = useState('')
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [activeEditor, setActiveEditor] = useState<EditToolId | 'customize' | null>(null)
  const [editorFrameUrl, setEditorFrameUrl] = useState<string | null>(null)
  const [toolbarConfig, setToolbarConfig] = useState<ToolbarConfig>(() => loadToolbarConfig())
  const [mediaDims, setMediaDims] = useState<{ w: number; h: number } | null>(null)
  const [hostBounds, setHostBounds] = useState<{ w: number; panelH: number; availH: number }>({
    w: 0,
    panelH: 0,
    availH: 420,
  })

  const hostRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const activeTake = useMemo(() => {
    if (!node) return undefined
    return (selectedTakeId ? node.takes.find((t) => t.id === selectedTakeId) : undefined) ?? getPrimaryTake(node)
  }, [node, selectedTakeId])

  const activeTakeIndex = useMemo(() => {
    if (!node || !activeTake) return -1
    return node.takes.findIndex((t) => t.id === activeTake.id)
  }, [node, activeTake])

  const syncVideoDims = useCallback((v: HTMLVideoElement) => {
    if (v.videoWidth > 0 && v.videoHeight > 0) {
      setMediaDims((prev) =>
        prev && prev.w === v.videoWidth && prev.h === v.videoHeight
          ? prev
          : { w: v.videoWidth, h: v.videoHeight },
      )
    }
  }, [])

  useEffect(() => {
    setSelectedTakeId(card.takeId ?? null)
    setPopover(null)
    setDocEditMode(false)
  }, [card.nodeId, card.takeId])

  useEffect(() => {
    if (!node) return
    setTitleDraft(node.title)
    setDescDraft(node.description || '')
    if (node.nodeType === 'DOCUMENT') {
      setDocDraft(String(node.content?.markdown ?? ''))
    }
  }, [node])

  useEffect(() => {
    setMediaDims(null)
    const v = videoRef.current
    if (v && v.videoWidth > 0 && v.videoHeight > 0) {
      setMediaDims({ w: v.videoWidth, h: v.videoHeight })
      return
    }
    const img = imgRef.current
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setMediaDims({ w: img.naturalWidth, h: img.naturalHeight })
    }
  }, [activeTake?.id, activeTake?.url, activeTake?.kind])

  // Esc 关闭全屏灯箱
  useEffect(() => {
    if (!lightboxOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightboxOpen])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const chatPanel = host.closest('.fws-chat') as HTMLElement | null
    const measure = () => {
      const w = host.clientWidth
      const bodyZoom = parseFloat(getComputedStyle(document.body).zoom || '1') || 1
      const panelH = chatPanel ? chatPanel.clientHeight : Math.round(window.innerHeight / bodyZoom)
      const headH = (chatPanel?.querySelector('.fws-chat-head') as HTMLElement | null)?.offsetHeight ?? 42
      const capsuleHeadH = (chatPanel?.querySelector('.fws-capsule-head') as HTMLElement | null)?.offsetHeight ?? 44
      const composerH = (chatPanel?.querySelector('.fws-chat-composer-wrap') as HTMLElement | null)?.offsetHeight ?? 138
      const planH = (chatPanel?.querySelector('.fws-plan-bar') as HTMLElement | null)?.offsetHeight ?? 0
      // 为对话消息区和底部输入框硬留出安全空间，防止拉宽对话框时预览撑破下方边界
      const availH = Math.max(120, panelH - headH - capsuleHeadH - composerH - planH - 84)
      setHostBounds((prev) =>
        prev.w === w && prev.panelH === panelH && prev.availH === availH ? prev : { w, panelH, availH },
      )
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(host)
    if (chatPanel) {
      ro.observe(chatPanel)
      const composerEl = chatPanel.querySelector('.fws-chat-composer-wrap') as HTMLElement | null
      const planEl = chatPanel.querySelector('.fws-plan-bar') as HTMLElement | null
      if (composerEl) ro.observe(composerEl)
      if (planEl) ro.observe(planEl)
    }
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [node?.id])

  const isVisualMedia = Boolean(
    node &&
      node.nodeType !== 'DOCUMENT' &&
      node.nodeType !== 'SCENE_3D' &&
      activeTake?.status !== 'GENERATING' &&
      activeTake?.url &&
      (activeTake.kind === 'VIDEO' || activeTake.kind === 'IMAGE'),
  )

  const fallbackRatio = useMemo(() => {
    if (!node) return null
    return (
      parseAspectRatio(node.recipes[0]?.aspectRatio) ??
      parseAspectRatio(typeof node.content?.aspectRatio === 'string' ? node.content.aspectRatio : null) ??
      parseAspectRatio(node.title.match(/(\d+\s*[:xX/]\s*\d+)/)?.[1] ?? null)
    )
  }, [node])

  const effectiveDims = mediaDims ?? fallbackRatio ?? (isVisualMedia ? { w: 16, h: 9 } : null)

  const tightFrame = useMemo(() => {
    if (!isVisualMedia || !effectiveDims || hostBounds.w <= 0) return null
    const ratio = effectiveDims.w / effectiveDims.h
    const panelH = hostBounds.panelH > 0 ? hostBounds.panelH : 720
    const preferredCap =
      ratio < 0.85
        ? Math.min(620, Math.round(panelH * 0.62))
        : Math.min(580, Math.round(panelH * 0.58))
    const maxMediaH = Math.max(120, Math.min(preferredCap, hostBounds.availH))
    const maxW = Math.max(140, Math.floor(hostBounds.w))
    const fittedW = Math.min(maxW, Math.round(maxMediaH * ratio))
    const isFullBleed = fittedW >= maxW - 4
    return {
      width: isFullBleed ? maxW : fittedW,
      aspectRatio: `${effectiveDims.w} / ${effectiveDims.h}`,
      isFullBleed,
      hasWings: !isFullBleed,
    }
  }, [isVisualMedia, effectiveDims, hostBounds.w, hostBounds.panelH, hostBounds.availH])

  useEffect(() => {
    if (!onSlotMetrics) return
    if (isVisualMedia && tightFrame) {
      onSlotMetrics({ width: tightFrame.width, aspectRatio: tightFrame.aspectRatio })
      return
    }
    const el = hostRef.current
    if (el && el.clientHeight > 0) {
      onSlotMetrics({ height: el.clientHeight })
    } else {
      onSlotMetrics(null)
    }
  }, [onSlotMetrics, isVisualMedia, tightFrame, node?.nodeType, hostBounds.w])

  // 为图像编辑弹窗提取当前画面（图片直接用 URL，视频抓取当前帧）
  const resolveStillFrameUrl = useCallback((): string | null => {
    if (!activeTake?.url) return null
    if (activeTake.kind === 'IMAGE') return activeTake.url
    if (activeTake.kind === 'VIDEO' && videoRef.current && videoRef.current.videoWidth > 0) {
      try {
        const v = videoRef.current
        const cv = document.createElement('canvas')
        cv.width = v.videoWidth
        cv.height = v.videoHeight
        const ctx = cv.getContext('2d')
        if (ctx) {
          ctx.drawImage(v, 0, 0, cv.width, cv.height)
          return cv.toDataURL('image/png')
        }
      } catch {
        // 跨域降级
      }
    }
    return activeTake.url
  }, [activeTake])

  if (!node) {
    return (
      <div className="fws-pure-empty-stage">
        <span style={{ fontSize: 12, color: 'rgba(238, 241, 245, 0.72)' }}>该资源节点已被删除或移除</span>
      </div>
    )
  }

  const isFav = Boolean(activeTake && node.favoriteTakeId === activeTake.id)
  const latestRecipe = node.recipes[0]
  const activePopover = popover
  const closePopover = () => {
    setPopover(null)
  }

  const togglePopover = (next: ActivePopover) => {
    setPopover((cur) => (cur === next ? null : next))
  }

  const handleSaveDoc = async () => {
    await updateNode(node.id, {
      content: { ...(node.content || {}), markdown: docDraft },
      description: docDraft.slice(0, 100),
    })
    setDocEditMode(false)
  }

  const handleCopyDoc = async () => {
    try {
      await navigator.clipboard.writeText(String(node.content?.markdown ?? ''))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // 忽略剪贴板权限错误
    }
  }

  const handleSaveInfo = async () => {
    const patch: { title?: string; description?: string } = {}
    if (titleDraft.trim() && titleDraft.trim() !== node.title) patch.title = titleDraft.trim()
    if (descDraft !== (node.description || '')) patch.description = descDraft
    if (Object.keys(patch).length > 0) {
      await updateNode(node.id, patch)
    }
    setPopover(null)
  }

  const handleDeleteCurrentTake = () => {
    if (!activeTake) return
    const takeToDelete = activeTake
    openConfirm({
      title: '确认删除资源',
      message: `确定要删除「${node.title} · ${takeToDelete.name}」吗？删除后无法恢复。`,
      confirmLabel: '确认删除',
      danger: true,
      onConfirm: async () => {
        const nextTakes = node.takes.filter((t) => t.id !== takeToDelete.id)
        const nextFav =
          node.favoriteTakeId === takeToDelete.id
            ? (nextTakes.find((t) => t.status === 'READY')?.id ?? '')
            : (node.favoriteTakeId ?? '')
        await updateNode(node.id, { takes: nextTakes, favoriteTakeId: nextFav })
        setSelectedTakeId(nextTakes[0]?.id ?? null)
        setLightboxOpen(false)
      },
    })
  }

  const handleDownloadTake = () => {
    if (!activeTake?.url) return
    const a = document.createElement('a')
    a.href = activeTake.url
    a.download = activeTake.name || `${node.title}`
    a.target = '_blank'
    a.rel = 'noreferrer'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const handleCreateAsset = async () => {
    await createNode({
      parentId: node.parentId,
      nodeType: 'ASSET',
      scopeCategory: node.scopeCategory,
      mediaKind: activeTake?.kind === 'VIDEO' ? 'VIDEO' : 'IMAGE',
      title: `${node.title} · 副本`,
      description: node.description ?? undefined,
      takes: activeTake ? [{ ...activeTake, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }] : [],
      recipes: node.recipes,
    })
  }

  const handleSaveToLibrary = async () => {
    await createNode({
      parentId: null,
      nodeType: 'ASSET',
      scopeCategory: 'MEDIA',
      mediaKind: activeTake?.kind === 'VIDEO' ? 'VIDEO' : 'IMAGE',
      title: `${node.title} · 资产库`,
      description: node.description ?? undefined,
      takes: activeTake ? [{ ...activeTake, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }] : [],
      recipes: node.recipes,
    })
  }

  const handleOpenEditTool = (tool: EditToolId) => {
    if (tool === 'cutout') {
      onDispatchEditPrompt?.(`【智能抠图】对「${node.title}」执行主体精准抠图，保留发丝与边缘细节，输出透明背景版本。`)
      setLightboxOpen(false)
      return
    }
    setEditorFrameUrl(resolveStillFrameUrl())
    setActiveEditor(tool)
  }

  const renderEditCapsule = (inLightbox = false) => (
    <PreviewEditCapsule
      isVideo={activeTake?.kind === 'VIDEO'}
      isFav={isFav}
      hasTake={Boolean(activeTake?.url)}
      config={toolbarConfig}
      inLightbox={inLightbox}
      onQuote={() => addNodesToChat([node.id])}
      onDownload={handleDownloadTake}
      onToggleFav={() => {
        if (activeTake) void setFavoriteTake(node.id, activeTake.id)
      }}
      onOpenTool={handleOpenEditTool}
      onDeleteTake={() => void handleDeleteCurrentTake()}
      onCreateAsset={() => void handleCreateAsset()}
      onSaveToLibrary={() => void handleSaveToLibrary()}
      onOpenCustomize={() => setActiveEditor('customize')}
    />
  )

  // 内部浮动弹层：资源信息（合并原配方展示） / 版本列表
  const renderOverlayPopover = () => {
    if (!activePopover) return null
    return (
      <div className="fws-pure-popover" onClick={(e) => e.stopPropagation()}>
        <div className="fws-pure-popover-head">
          <span>{activePopover === 'info' ? '资源信息' : `版本列表 (${node.takes.length})`}</span>
          <button className="fws-pure-popover-close" onClick={closePopover} aria-label="关闭浮层">
            <X size={12} />
          </button>
        </div>

        {activePopover === 'info' && (
          <div className="fws-pure-popover-body">
            <input
              className="fws-input"
              style={{ height: 26, fontSize: 12, marginBottom: 6 }}
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              placeholder="资源标题"
            />
            <textarea
              className="fws-textarea"
              rows={2}
              style={{ fontSize: 11.5 }}
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
              placeholder="资源描述、镜头说明或备注..."
            />
            {(mediaDims || latestRecipe) && (
              <div className="fws-info-meta-block">
                {mediaDims && (
                  <div className="fws-mono" style={{ fontSize: 10.5, color: 'var(--ws-text-3)' }}>
                    原始尺寸：{mediaDims.w} × {mediaDims.h}
                  </div>
                )}
                {latestRecipe && (
                  <div className="fws-info-recipe-box">
                    <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--ws-text-2)', marginBottom: 3 }}>
                      生成配方{latestRecipe.model ? ` · ${latestRecipe.model}` : ''}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--ws-text-3)', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                      {latestRecipe.prompt}
                    </div>
                  </div>
                )}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 6 }}>
              <button className="fws-btn is-sm is-cta" onClick={() => void handleSaveInfo()}>
                <Save size={11.5} /> 保存信息
              </button>
            </div>
          </div>
        )}

        {activePopover === 'versions' && (
          <div className="fws-pure-popover-body">
            <div className="fws-pure-version-grid">
              {node.takes.map((t, idx) => {
                const active = activeTake?.id === t.id
                const fav = node.favoriteTakeId === t.id
                return (
                  <button
                    key={t.id}
                    className={`fws-preview-thumb ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      setSelectedTakeId(t.id)
                      setPopover(null)
                    }}
                    title={t.name || `版本 ${idx + 1}`}
                  >
                    {t.url && t.kind === 'IMAGE' ? (
                      <img src={t.url} alt="" loading="lazy" decoding="async" />
                    ) : t.url && t.kind === 'VIDEO' ? (
                      <video src={t.url} muted playsInline preload="metadata" />
                    ) : t.status === 'GENERATING' ? (
                      <Loader2 size={11} className="fws-spin" />
                    ) : (
                      <span className="fws-mono" style={{ fontSize: 10 }}>
                        V{idx + 1}
                      </span>
                    )}
                    {fav && <span className="fws-preview-thumb-fav" />}
                  </button>
                )
              })}
              <button
                className="fws-preview-thumb fws-pure-thumb-add"
                onClick={() => {
                  setPopover(null)
                  fileInputRef.current?.click()
                }}
                title="上传新版本"
              >
                <Upload size={12} />
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <div
        ref={hostRef}
        className={`fws-pure-slot ${slotLabel ? 'is-compare-slot' : 'is-single-slot'} ${
          slotLabel && isSlotActive ? 'is-slot-active' : ''
        } ${isVisualMedia && tightFrame?.hasWings ? 'has-ambient-wings' : ''}`}
        onClick={() => onSelectSlot?.()}
      >
        {/* 1. 文档类型 */}
        {node.nodeType === 'DOCUMENT' && (
          <div className="fws-pure-doc-frame">
            <div className="fws-pure-float-top" onClick={(e) => e.stopPropagation()}>
              <button
                className="fws-pure-pill fws-pure-title-pill"
                onClick={() => togglePopover('info')}
                title="查看或重命名文档"
              >
                {slotLabel && <span className="fws-slot-tag">{slotLabel}</span>}
                <FileText size={11.5} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />
                <span>{node.title}</span>
              </button>

              <div className="fws-pure-pill-group">
                <button
                  className={`fws-pure-icon-btn ${!docEditMode ? 'is-active' : ''}`}
                  onClick={() => setDocEditMode(false)}
                  title="易读模式"
                >
                  易读
                </button>
                <button
                  className={`fws-pure-icon-btn ${docEditMode ? 'is-active' : ''}`}
                  onClick={() => setDocEditMode(true)}
                  title="编辑文档"
                >
                  <Pencil size={11} />
                </button>
                {docEditMode && (
                  <button
                    className="fws-pure-icon-btn is-primary"
                    onClick={() => void handleSaveDoc()}
                    title="保存文档 (Ctrl+S)"
                  >
                    <Save size={11} />
                  </button>
                )}
                <button
                  className="fws-pure-icon-btn"
                  onClick={() => void handleCopyDoc()}
                  title={copied ? '已复制' : '复制全文'}
                >
                  {copied ? <Check size={11} /> : <Copy size={11} />}
                </button>
              </div>
            </div>

            {renderOverlayPopover()}

            <div className="fws-pure-doc-body">
              {docEditMode ? (
                <textarea
                  className="fws-textarea fws-preview-doc-editor"
                  rows={8}
                  value={docDraft}
                  onChange={(e) => setDocDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                      e.preventDefault()
                      void handleSaveDoc()
                    }
                  }}
                />
              ) : (
                <div
                  className="fws-md-prose fws-preview-doc-prose"
                  dangerouslySetInnerHTML={{
                    __html: renderSafeMd(
                      String(node.content?.markdown || '*（文档暂无内容，点击右上编辑或直接让 AI 撰写）*'),
                    ),
                  }}
                />
              )}
            </div>
          </div>
        )}

        {/* 2. 3D 导演台场景 */}
        {node.nodeType === 'SCENE_3D' && (
          <div className="fws-pure-empty-stage">
            <div className="fws-pure-float-top" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="fws-pure-pill fws-pure-title-pill"
                onClick={() => togglePopover('info')}
                title="查看资源信息"
              >
                {slotLabel && <span className="fws-slot-tag">{slotLabel}</span>}
                <Box size={11.5} style={{ color: 'var(--ws-sky)', flexShrink: 0 }} />
                <span>{node.title}</span>
              </button>
              <button
                className="fws-pure-pill is-primary"
                onClick={() => {
                  const epId = node.content?.directorEpisodeId
                  navigate(epId ? `/workshop/${projectId}/episodes/${epId}/director` : `/workshop/${projectId}`)
                }}
              >
                <Box size={11.5} /> 启动 3D 导演台
              </button>
            </div>
            {renderOverlayPopover()}
            <Box size={26} style={{ color: 'var(--ws-sky)', opacity: 0.85, marginTop: 18 }} />
            <div style={{ fontSize: 12, color: 'rgba(238,241,245,0.82)' }}>3D 骨骼构图与机位导演台</div>
          </div>
        )}

        {/* 3. 图像 / 视频 / 音频 / 空态（左上角独立资源信息按钮，绑定当前资源） */}
        {node.nodeType !== 'DOCUMENT' && node.nodeType !== 'SCENE_3D' && (
          <>
            <button
              type="button"
              className={`fws-pure-corner-info ${activePopover === 'info' ? 'is-active' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                togglePopover('info')
              }}
              title={`资源信息与配方 · ${node.title}`}
              aria-label="资源信息与配方"
            >
              {slotLabel && <span className="fws-slot-tag">{slotLabel}</span>}
              <Info size={13} />
            </button>

            {renderOverlayPopover()}

            <div
              className={`fws-pure-media-frame ${
                isVisualMedia
                  ? tightFrame?.isFullBleed
                    ? 'has-visual-media is-full-bleed'
                    : 'has-visual-media is-centered-elevated'
                  : 'is-non-visual'
              } ${slotLabel && isSlotActive ? 'is-slot-ring' : ''}`}
              style={
                isVisualMedia && tightFrame
                  ? { width: tightFrame.width, aspectRatio: tightFrame.aspectRatio }
                  : undefined
              }
            >
              {activeTake?.status === 'GENERATING' ? (
                <div className="fws-preview-empty">
                  <Loader2 size={20} className="fws-spin" style={{ color: 'var(--ws-accent)' }} />
                  <span>AI 正在生成此版本…</span>
                </div>
              ) : activeTake?.url ? (
                activeTake.kind === 'VIDEO' ? (
                  <video
                    ref={videoRef}
                    key={activeTake.url}
                    src={activeTake.url}
                    controls
                    playsInline
                    preload="metadata"
                    className={`fws-preview-media-el ${tightFrame ? 'is-tight-fill' : ''}`}
                    onLoadedMetadata={(e) => syncVideoDims(e.currentTarget)}
                    onLoadedData={(e) => syncVideoDims(e.currentTarget)}
                    onCanPlay={(e) => syncVideoDims(e.currentTarget)}
                    onResize={(e) => syncVideoDims(e.currentTarget)}
                  />
                ) : activeTake.kind === 'AUDIO' || activeTake.kind === 'MUSIC' ? (
                  <div className="fws-preview-empty" style={{ paddingTop: 42 }}>
                    <Music size={22} style={{ color: 'var(--ws-accent)' }} />
                    <audio src={activeTake.url} controls style={{ width: '92%' }} />
                  </div>
                ) : (
                  <img
                    ref={imgRef}
                    key={activeTake.url}
                    src={activeTake.url}
                    alt={node.title}
                    decoding="async"
                    className={`fws-preview-media-el is-zoomable ${tightFrame ? 'is-tight-fill' : ''}`}
                    onLoad={(e) => {
                      const img = e.currentTarget
                      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        setMediaDims({ w: img.naturalWidth, h: img.naturalHeight })
                      }
                    }}
                    onClick={(e) => {
                      if (!slotLabel || isSlotActive) {
                        e.stopPropagation()
                        setLightboxOpen(true)
                      }
                    }}
                    title="点击放大预览"
                  />
                )
              ) : (
                <div className="fws-preview-empty" style={{ paddingTop: 42 }}>
                  <ImageIcon size={20} style={{ color: 'rgba(238,241,245,0.55)' }} />
                  <span>暂无画面，直接在下方让 AI 生成</span>
                </div>
              )}
            </div>

            {/* 底部居中编辑胶囊（图片/视频预览时显现） */}
            {isVisualMedia && renderEditCapsule(false)}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,audio/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const files = Array.from(e.target.files || [])
                if (files.length) void uploadMediaFiles(files, { targetNodeId: node.id })
                e.target.value = ''
              }}
            />
          </>
        )}
      </div>

      {/* 全屏 Portal 放大预览灯箱（脱离顶舱 clip-path，彻底解决被遮挡问题，内置底部编辑胶囊） */}
      {lightboxOpen &&
        activeTake?.url &&
        createPortal(
          <div className="fws-lightbox" onClick={() => setLightboxOpen(false)}>
            <button
              className="fws-lightbox-close"
              onClick={() => setLightboxOpen(false)}
              title="关闭 (Esc)"
              aria-label="关闭放大预览"
            >
              <X size={18} />
            </button>
            <div className="fws-lightbox-stage" onClick={(e) => e.stopPropagation()}>
              {activeTake.kind === 'VIDEO' ? (
                <video src={activeTake.url} controls playsInline autoPlay className="fws-lightbox-media" />
              ) : (
                <img src={activeTake.url} alt={node.title} className="fws-lightbox-media" />
              )}
            </div>
            {renderEditCapsule(true)}
          </div>,
          document.body,
        )}

      {/* 涂鸦编辑弹窗 */}
      {activeEditor === 'doodle' && editorFrameUrl && (
        <DoodleEditModal
          imageUrl={editorFrameUrl}
          title={node.title}
          onClose={() => setActiveEditor(null)}
          onSubmitPrompt={(p, file) => {
            if (file) void uploadMediaFiles([file], { targetNodeId: node.id })
            onDispatchEditPrompt?.(p)
            setLightboxOpen(false)
          }}
        />
      )}

      {/* 多角度编辑弹窗 */}
      {activeEditor === 'multi_angle' && editorFrameUrl && (
        <MultiAngleModal
          imageUrl={editorFrameUrl}
          title={node.title}
          onClose={() => setActiveEditor(null)}
          onGenerate={(p) => {
            onDispatchEditPrompt?.(p)
            setLightboxOpen(false)
          }}
        />
      )}

      {/* 图片超清弹窗 */}
      {activeEditor === 'upscale' && editorFrameUrl && (
        <UpscaleModal
          imageUrl={editorFrameUrl}
          title={node.title}
          onClose={() => setActiveEditor(null)}
          onGenerate={(p) => {
            onDispatchEditPrompt?.(p)
            setLightboxOpen(false)
          }}
        />
      )}

      {/* 自定义工具栏弹窗 */}
      {activeEditor === 'customize' && (
        <CustomizeToolbarModal
          config={toolbarConfig}
          onClose={() => setActiveEditor(null)}
          onSave={(next) => {
            setToolbarConfig(next)
            saveToolbarConfig(next)
          }}
        />
      )}

      {/* 裁剪 / 调色 / 旋转镜像 / 宫格切分 实时画布编辑弹窗 */}
      {(activeEditor === 'crop' ||
        activeEditor === 'color_grade' ||
        activeEditor === 'rotate_flip' ||
        activeEditor === 'grid_split') &&
        editorFrameUrl && (
          <QuickCanvasEditModal
            mode={activeEditor}
            imageUrl={editorFrameUrl}
            node={node}
            take={activeTake}
            onClose={() => setActiveEditor(null)}
            onSaveFiles={async (files, asNewNodes) => {
              if (asNewNodes) {
                await uploadMediaFiles(files, { parentId: node.parentId })
              } else {
                await uploadMediaFiles(files, { targetNodeId: node.id })
              }
            }}
          />
        )}
    </>
  )
}
