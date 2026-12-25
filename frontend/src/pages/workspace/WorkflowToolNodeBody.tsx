import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Box,
  Brush,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Library,
  Music,
  SlidersHorizontal,
  Upload,
  Video,
} from 'lucide-react'
import {
  MODALITY_COLOR,
  MODALITY_LABEL,
  findToolById,
  isProcessTool,
  resolveProcessSubTool,
  type AtomicToolDef,
  type ModalityKind,
} from './atomicTools'
import {
  ANNOTATION_COLORS,
  CropViewportStage,
  OutpaintViewportStage,
  ProcessBottomDock,
  ProcessInspectorPanel,
  ProcessToolRail,
  ProcessViewportOverlay,
  annotationTokenOf,
  appendAnnotationToken,
  buildProcessPreviewStyle,
  extractAnnotationNumbers,
  parseEditAnnotations,
  removeAnnotationToken,
  stripAllAnnotationTokens,
  type DrawToolKind,
  type EditAnnotation,
} from './ProcessNodeStudio'
import {
  analyzeOutpaintFrame,
  clampOutpaintPx,
  computeDefaultOutpaintFrame,
  resolveOutpaintState,
  resolveSourceSize,
  type OutpaintSize,
} from './outpaintMath'
import { resolveCropState } from './cropMath'
import { RelightViewportStage } from './RelightStudio'
import {
  clampNum,
  parseRelightLights,
  shortestAngleDelta,
  wrapAzimuth,
  type RelightLight,
} from './relightMath'
import {
  ModelBrandIcon,
  alignMediaParamsForModel,
  findModelCatalogItem,
  getModelsForTool,
  type ModelCatalogItem,
} from './modelCatalog'
import ModelPickerPopover from './ModelPickerPopover'
import { getBodyZoom, getFixedViewport } from './menuPosition'
import MediaSettingsButton from './MediaSettingsPopover'
import { isMediaGenTool, mediaAspectCss } from './mediaRatios'
import { useWorkflowStore } from './workflowStore'
import { useWorkspaceStore } from './workspaceStore'
import ToolNodeComposer from './ToolNodeComposer'
import { getAllowedRefModalities, resolveInputBindings, type ToolInputParam } from './toolInputs'
import { api } from '../../api/client'
import type { WorkflowNode, WorkflowPromptRef, WorkspaceNode } from './types'

type ParamPatch = Partial<NonNullable<WorkflowNode['params']>>

interface Props {
  node: WorkflowNode
  isExpanded: boolean
  inSources: WorkflowNode[]
  backendModelIds: string[]
  onUpdateParams: (patch: ParamPatch) => void
  onPickRefMaterial: (material: WorkspaceNode) => WorkflowPromptRef | null
  onOpenSpatialPaint: () => void
  /** 从参数行圆点按下：把该参数上的连线「拿起来」，拖到别处松手即断开 / 改接（画布负责拖拽状态机） */
  onDragParamWire: (e: React.MouseEvent, paramKey: string, srcNodeId: string) => void
  /** 处理节点切换二级工具后通知画布重新居中适配视口（避免如智能扩图增高后底部裁切） */
  onProcessSubToolChanged?: () => void
  onRun: () => void
  onCancel: () => void
}

/** 接入参数行的素材缩略（上游节点有产物时给缩略图，否则给模态图标） */
function InputThumb({ node }: { node: WorkflowNode }) {
  if (node.outputUrl && node.kind === 'IMAGE') return <img src={node.outputUrl} alt="" />
  if (node.outputUrl && node.kind === 'VIDEO') return <video src={node.outputUrl} muted playsInline preload="metadata" />
  if (node.kind === 'AUDIO') return <Music size={11} />
  if (node.kind === 'DOCUMENT') return <FileText size={11} />
  if (node.kind === '3D') return <Box size={11} />
  return <ImageIcon size={11} />
}

const ACCEPT_BY_MODALITY: Record<string, string> = {
  IMAGE: 'image/*',
  VIDEO: 'video/*',
  AUDIO: 'audio/*',
  DOCUMENT: '.txt,.md,.pdf,.doc,.docx,.srt',
}

/** 个人资产库素材条目（/api/library/assets 返回的 Asset 精简视图） */
interface LibraryAssetLite {
  id: number
  name: string
  category: string
  fileRef: string
  contentType?: string
  thumbnailRef?: string | null
}

const ASSET_CATEGORY_LABEL: Record<string, string> = {
  ROLE: '角色',
  SCENE: '场景',
  PROP: '道具',
  OTHER: '其他',
  WORK: '作品',
  THREE_D_MODEL: '3D',
  AUDIO: '音频',
  VIDEO: '视频',
  SUBTITLE: '字幕',
}

/** 资产库的类别只说明用途，真实模态要看文件本身 */
function assetModality(a: LibraryAssetLite): ModalityKind {
  const ct = (a.contentType || '').toLowerCase()
  const ref = (a.fileRef || '').toLowerCase()
  if (a.category === 'AUDIO' || ct.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac)$/.test(ref)) return 'AUDIO'
  if (a.category === 'VIDEO' || a.category === 'WORK' || ct.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi)$/.test(ref)) return 'VIDEO'
  if (a.category === 'SUBTITLE' || /\.(srt|ass|vtt)$/.test(ref)) return 'DOCUMENT'
  if (a.category === 'THREE_D_MODEL' || /\.(glb|gltf|obj|fbx)$/.test(ref)) return '3D'
  return 'IMAGE'
}

function assetMatchesModality(a: LibraryAssetLite, modality: ModalityKind) {
  const m = assetModality(a)
  if (m === modality) return true
  return modality === 'VIDEO' && m === 'EDIT'
}

/** 资产库列表缩略图：图片直接出图，3D 有预览图用预览图，其余用模态图标 */
function LibraryAssetThumb({ asset }: { asset: LibraryAssetLite }) {
  const m = assetModality(asset)
  if (m === 'IMAGE') return <img src={`/api/files/${asset.fileRef}`} alt="" loading="lazy" />
  if (m === '3D' && asset.thumbnailRef) return <img src={`/api/files/${asset.thumbnailRef}`} alt="" loading="lazy" />
  if (m === 'VIDEO') return <Video size={14} />
  if (m === 'AUDIO') return <Music size={14} />
  if (m === 'DOCUMENT') return <FileText size={14} />
  return <Box size={14} />
}

/**
 * 接入参数选择浮层，两级：
 * 一级「上传本地文件 / 从资产库导入」；二级按当前参数的模态列出个人资产库素材，
 * 点选后导入项目素材并直接接到该参数。项目内素材走左侧素材区，这里不再重复提供。
 */
function InputPickerPopover({
  param,
  rect,
  onPick,
  onUpload,
  onClose,
}: {
  param: ToolInputParam
  rect: DOMRect
  onPick: (material: WorkspaceNode) => void
  onUpload: () => void
  onClose: () => void
}) {
  const [level, setLevel] = useState<'root' | 'library'>('root')
  const [assets, setAssets] = useState<LibraryAssetLite[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [importingId, setImportingId] = useState<number | null>(null)

  useEffect(() => {
    if (level !== 'library') return
    let alive = true
    setLoading(true)
    api<LibraryAssetLite[]>('/api/library/assets')
      .then((list) => {
        if (alive) setAssets(Array.isArray(list) ? list : [])
      })
      .catch(() => {
        if (alive) setAssets([])
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [level])

  const items = useMemo(
    () => (assets || []).filter((a) => assetMatchesModality(a, param.modality)),
    [assets, param.modality],
  )

  const pickAsset = async (asset: LibraryAssetLite) => {
    if (importingId != null) return
    // 项目里已有这份资产（此前从资产库导入过）就直接复用，不重复生成素材
    const existing = useWorkspaceStore
      .getState()
      .nodes.find((n) => Number(n.content?.sourceLibraryAssetId) === asset.id)
    if (existing) {
      onPick(existing)
      return
    }
    setImportingId(asset.id)
    const created = await useWorkflowStore.getState().importLibraryAssets([asset.id])
    setImportingId(null)
    if (created[0]) onPick(created[0])
  }

  const z = getBodyZoom()
  const { width: vw, height: vh } = getFixedViewport()
  const width = level === 'library' ? 236 : 212
  const estH = level === 'library' ? 276 : 84
  const left = Math.max(8, Math.min(rect.left / z, vw - width - 8))
  const anchorTop = rect.top / z
  const anchorBottom = rect.bottom / z
  const openAbove = anchorBottom + 4 + estH > vh - 10 && anchorTop > estH + 14
  const popPosStyle: React.CSSProperties = openAbove
    ? { position: 'fixed', left, bottom: Math.max(8, vh - anchorTop + 4), width }
    : { position: 'fixed', left, top: Math.min(vh - estH - 8, anchorBottom + 4), width }
  return createPortal(
    <div
      className="ws-v4-root"
      style={{ position: 'fixed', inset: 0, zIndex: 318 }}
      onMouseDown={(e) => {
        e.stopPropagation()
        if (!(e.target as HTMLElement).closest('.kip-pop')) onClose()
      }}
      onMouseUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="kip-pop" style={popPosStyle}>
        {level === 'root' ? (
          <>
            <button type="button" className="kip-upload" onClick={onUpload}>
              <Upload size={12} />
              <span>上传本地文件</span>
            </button>
            <button type="button" className="kip-entry" onClick={() => setLevel('library')}>
              <Library size={12} />
              <span>从资产库导入</span>
              <ChevronRight size={12} className="kip-entry-arrow" />
            </button>
          </>
        ) : (
          <>
            <div className="kip-head">
              <button type="button" className="kip-back" onClick={() => setLevel('root')} aria-label="返回">
                <ChevronLeft size={13} />
              </button>
              <span className="kip-title">从资产库导入</span>
              <span className="kip-sub">{MODALITY_LABEL[param.modality]}</span>
            </div>
            <div className="kip-list">
              {loading ? (
                <div className="kip-empty">正在加载资产库…</div>
              ) : !items.length ? (
                <div className="kip-empty">资产库暂无匹配素材</div>
              ) : (
                items.map((a) => (
                  <button
                    type="button"
                    key={a.id}
                    className="kip-asset"
                    disabled={importingId != null}
                    title={a.name}
                    onClick={() => void pickAsset(a)}
                  >
                    <span className="kip-asset-thumb">
                      <LibraryAssetThumb asset={a} />
                    </span>
                    <span className="kip-asset-name">{a.name}</span>
                    {importingId === a.id ? (
                      <span className="kip-asset-busy">导入中…</span>
                    ) : (
                      <span className="kip-asset-cat">{ASSET_CATEGORY_LABEL[a.category] || a.category}</span>
                    )}
                  </button>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}

/**
 * 已接入素材的缩略图横排：圆角小预览图横向排列，超出宽度时用滚轮横向滑动浏览。
 * 画布的缩放/平移是在画布元素上挂的原生 wheel 监听，React 的 stopPropagation 拦不住，
 * 这里直接挂原生监听把它们截在前面。
 */
function InputSlots({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return
      e.stopPropagation()
      el.scrollLeft += e.deltaY + e.deltaX
    }
    el.addEventListener('wheel', onWheel)
    return () => el.removeEventListener('wheel', onWheel)
  }, [])
  return <div ref={ref} className="krea-input-slots">{children}</div>
}

/**
 * 接入参数：常驻卡片底部的分区（收起态也留一行摘要），展开后把接到该节点的各参数逐项细分。
 * 每行结构 = 端口色点 + 参数名 + 素材缩略图横排（溢出可横向滑动）+ 右侧接入按钮；
 * 参考图 / 参考视频 / 参考音频允许接入多个输入，都摆在同一个缩略图行里。
 * 展开动画走 grid-template-rows 0fr → 1fr，向下把卡片底边推开。
 * 展开态放在 store 里（wfInputPanelOpen）而不是本地 state：画布拖线时要能把某个节点的参数行
 * 临时打开，好让连线有可落的圆点。
 */
function InputParamsMenu({
  node,
  upstream,
  cardExpanded,
  onBind,
  onUnbind,
  onPaint,
  onDragParam,
}: {
  node: WorkflowNode
  upstream: WorkflowNode[]
  /** 卡片是否已展开：收起时没有任何参数行可看，参数面板必须强制关闭 */
  cardExpanded: boolean
  onBind: (key: string, material: WorkspaceNode) => void
  onUnbind: (key: string, srcNodeId: string) => void
  onPaint: () => void
  onDragParam: (e: React.MouseEvent, paramKey: string, srcNodeId: string) => void
}) {
  const panelOpen = useWorkflowStore((s) => Boolean(s.wfInputPanelOpen[node.id]))
  // 收拢动效期间仅保活行圆点（.is-collapsing），不再阻断 .krea-inputs-body 立刻收拢
  const [collapsing, setCollapsing] = useState(false)
  // 接入参数栏独立于提示词区（cardExpanded），卡片未展开提示词时也可独立展开 / 收起
  const open = panelOpen
  void cardExpanded
  const [picking, setPicking] = useState<{ param: ToolInputParam; rect: DOMRect } | null>(null)
  const uploadParamRef = useRef<ToolInputParam | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputsRef = useRef<HTMLDivElement>(null)
  const headPortRef = useRef<HTMLSpanElement>(null)
  /** 记录本次向上展开接入参数时实际施加的 y 偏移量，收起时按等量精准归位，避免累积漂移或凭空下移 */
  const shiftedDeltaRef = useRef(0)
  const collapseTimerRef = useRef<number | null>(null)
  const shiftTimerRef = useRef<number | null>(null)
  const bindings = resolveInputBindings(node, upstream)
  const filled = bindings.filter((b) => b.nodes.length).length

  useEffect(() => {
    return () => {
      if (collapseTimerRef.current) window.clearTimeout(collapseTimerRef.current)
      if (shiftTimerRef.current) window.clearTimeout(shiftTimerRef.current)
    }
  }, [])

  /** 测量接入参数列表的真实展开高度（不切换 is-measuring，避免打断 0fr→1fr 过渡） */
  const measureListHeight = () => {
    const el = listRef.current
    if (!el) return 0
    const rowSum = Array.from(el.children).reduce((sum, c) => sum + (c as HTMLElement).offsetHeight, 0)
    return Math.round(Math.max(el.scrollHeight, rowSum))
  }

  /** 带 240ms 同步过渡地平移节点 y，与 .krea-inputs-body 的 grid-template-rows 过渡保持同速，锁住底边不动 */
  const shiftNodeY = (deltaY: number) => {
    if (!deltaY) return
    const st = useWorkflowStore.getState()
    const cur = st.wfNodes.find((n) => n.id === node.id)
    if (!cur) return
    const nodeEl = inputsRef.current?.closest<HTMLElement>('.wf-node')
    if (nodeEl) {
      nodeEl.classList.add('is-anchor-shifting')
      if (shiftTimerRef.current) window.clearTimeout(shiftTimerRef.current)
      shiftTimerRef.current = window.setTimeout(() => {
        nodeEl.classList.remove('is-anchor-shifting')
        shiftTimerRef.current = null
      }, 260)
    }
    st.moveWfNodes([{ id: cur.id, x: cur.x, y: Math.round(cur.y + deltaY) }])
  }

  /**
   * 量顶栏点与各行点的中心（相对卡片 .wf-node 的布局坐标）。
   * 圆点是绝对定位、包含块就是卡片，所以「相对卡片坐标」与元素自身 translate 偏移 1:1。
   */
  const measurePorts = () => {
    const nodeEl = inputsRef.current?.closest<HTMLElement>('.wf-node')
    const headEl = headPortRef.current
    if (!nodeEl || !headEl) return null
    const nr = nodeEl.getBoundingClientRect()
    const scale = nr.width / (nodeEl.offsetWidth || 1) || 1
    const centerOf = (el: HTMLElement) => {
      const r = el.getBoundingClientRect()
      return { x: (r.left + r.width / 2 - nr.left) / scale, y: (r.top + r.height / 2 - nr.top) / scale }
    }
    const rows = Array.from(nodeEl.querySelectorAll<HTMLElement>('.krea-input-row[data-param-key]'))
      .map((row) => {
        const port = row.querySelector<HTMLElement>('.krea-input-port')
        return port ? { port, ...centerOf(port) } : null
      })
      .filter((r): r is { port: HTMLElement; x: number; y: number } => Boolean(r))
    return { head: centerOf(headEl), rows }
  }

  /** 展开动效：顶栏那 1 个点分化为 N 个参数行点，各自从顶栏位置平移到本行。
      不切换 .is-measuring 也不强制重排父级，确保 .krea-inputs-body 的 0fr→1fr 与卡片 top 上移同帧起步。 */
  const playExpandPorts = () => {
    const box = inputsRef.current
    const listEl = listRef.current
    if (!box || !listEl) return
    const headBtn = box.querySelector<HTMLElement>('.krea-inputs-head')
    const headH = headBtn?.offsetHeight || 36
    const rows = Array.from(listEl.querySelectorAll<HTMLElement>('.krea-input-row[data-param-key]'))
    for (const row of rows) {
      const port = row.querySelector<HTMLElement>('.krea-input-port')
      if (!port) continue
      const dy = -(headH / 2 + row.offsetTop + row.offsetHeight / 2)
      if (typeof port.animate === 'function') {
        port.animate(
          [{ translate: `0px ${dy}px` }, { translate: '0px 0px' }],
          { duration: 240, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        )
      }
    }
  }

  /** 收拢动效：N 个参数行点平移回顶栏位置。store 已在 toggleOpen 里立即关闭（连线与列表同步收拢），
      这里用 .is-collapsing 让行点在 240ms 内保持可见，动效结束再隐藏并清理位移 */
  const playCollapsePorts = () => {
    const m = measurePorts()
    if (collapseTimerRef.current) window.clearTimeout(collapseTimerRef.current)
    setCollapsing(true)
    if (m) {
      for (const r of m.rows) {
        r.port.style.translate = `${m.head.x - r.x}px ${m.head.y - r.y}px`
      }
    }
    collapseTimerRef.current = window.setTimeout(() => {
      setCollapsing(false)
      if (m) for (const r of m.rows) r.port.style.translate = ''
      collapseTimerRef.current = null
    }, 240)
  }

  // 展开态真正生效后播放分化位移；外部（如双击图像区 / Esc）关闭时也补齐收拢动效与原位归还
  const prevOpenRef = useRef(open)
  useLayoutEffect(() => {
    if (open === prevOpenRef.current) return
    prevOpenRef.current = open
    if (open) {
      playExpandPorts()
    } else {
      if (!collapseTimerRef.current) playCollapsePorts()
      if (shiftedDeltaRef.current > 0) {
        const back = shiftedDeltaRef.current
        shiftedDeltaRef.current = 0
        shiftNodeY(back)
      }
    }
  }, [open])

  const startUpload = () => {
    uploadParamRef.current = picking?.param || null
    setPicking(null)
    fileRef.current?.click()
  }

  /**
   * 展开 / 收起接入参数（独立于提示词区）：
   * 展开时向上延伸（节点上移 Δ、底边不动），并记录实际偏移量 shiftedDeltaRef；
   * 收起时仅按已记录偏移量同步回归原位（同时列表立刻收拢），避免节点卡片整体下移或错位。
   */
  const toggleOpen = () => {
    const st = useWorkflowStore.getState()
    if (panelOpen) {
      const back = shiftedDeltaRef.current
      shiftedDeltaRef.current = 0
      playCollapsePorts()
      if (back > 0) shiftNodeY(back)
      st.setWfInputPanelOpen(node.id, false)
    } else {
      if (collapseTimerRef.current) {
        window.clearTimeout(collapseTimerRef.current)
        collapseTimerRef.current = null
      }
      setCollapsing(false)
      const delta = measureListHeight()
      if (delta > 0) {
        shiftedDeltaRef.current = delta
        shiftNodeY(-delta)
      }
      st.setWfInputPanelOpen(node.id, true)
    }
  }

  return (
    <div className={`krea-inputs ${open ? 'is-open' : ''} ${collapsing ? 'is-collapsing' : ''}`} ref={inputsRef}>
      <button
        type="button"
        className="krea-inputs-head"
        onClick={(e) => {
          e.stopPropagation()
          toggleOpen()
        }}
      >
        {/* 顶栏点：灰色示意（入边落点），不做 hover；展开时它迁移分化为下方各行点 */}
        <span ref={headPortRef} className="port-in" style={{ background: 'var(--ink-3)' }} title="输入端口" />
        <SlidersHorizontal size={12} />
        <strong>接入参数</strong>
        <span>{filled ? `${filled}/${bindings.length} 已接入` : `${bindings.length} 项`}</span>
        <ChevronDown size={13} className="krea-inputs-caret" />
      </button>

      <div className="krea-inputs-body">
        <div className="krea-inputs-list" ref={listRef}>
          {bindings.map((b) => (
            <div
              key={b.param.key}
              data-param-key={b.param.key}
              className={`krea-input-row ${b.nodes.length ? 'is-filled' : ''}`}
            >
              <span
                className="krea-input-port"
                style={{ background: MODALITY_COLOR[b.param.modality] }}
                title={b.nodes.length ? '按住拖出可断开连线；拖到别的参数行 / 节点可改接' : '这个参数还没有接入'}
                onMouseDown={(e) => {
                  if (e.button !== 0) return
                  // 拦在节点拖动之前：这 9px 是「把线拿起来」的手柄，不是拖动卡片
                  e.stopPropagation()
                  // 多输入行（参考图 / 视频 / 音频）拿最后接入的一条，和缩略图从右往左的阅读顺序一致
                  const src = b.nodes[b.nodes.length - 1]
                  if (src) onDragParam(e, b.param.key, src.id)
                }}
              />
              <span className="krea-input-name">{b.param.label}</span>
              <InputSlots>
                {b.nodes.length ? (
                  b.nodes.map((src) => (
                    <span key={src.id} className="krea-input-thumb" title={src.title}>
                      <InputThumb node={src} />
                      <button
                        type="button"
                        className="krea-input-clear"
                        title="解除接入"
                        onClick={(e) => {
                          e.stopPropagation()
                          onUnbind(b.param.key, src.id)
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))
                ) : (
                  <span className="krea-input-empty">未接入</span>
                )}
              </InputSlots>
              {b.param.action === 'paint' ? (
                <button
                  type="button"
                  className="krea-input-add"
                  onClick={(e) => {
                    e.stopPropagation()
                    onPaint()
                  }}
                >
                  绘制
                </button>
              ) : (
                <button
                  type="button"
                  className="krea-input-add"
                  onClick={(e) => {
                    e.stopPropagation()
                    setPicking({ param: b.param, rect: e.currentTarget.getBoundingClientRect() })
                  }}
                >
                  Add file
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        hidden
        accept={ACCEPT_BY_MODALITY[picking?.param.modality || uploadParamRef.current?.modality || 'IMAGE']}
        onChange={async (e) => {
          const file = e.target.files?.[0]
          const param = uploadParamRef.current
          e.target.value = ''
          if (!file || !param) return
          const created = await useWorkspaceStore.getState().uploadMediaFiles([file])
          if (created?.[0]) onBind(param.key, created[0])
        }}
      />

      {picking && (
        <InputPickerPopover
          param={picking.param}
          rect={picking.rect}
          onPick={(mat) => {
            onBind(picking.param.key, mat)
            setPicking(null)
          }}
          onUpload={startUpload}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  )
}

/** 粗略估算单行文本宽度（中文按全角，拉丁/数字按 0.56 倍字宽），用于给下拉浮层定宽 */
function estimateTextWidth(text: string, fontSize: number): number {
  let w = 0
  for (const ch of text) {
    w += /[\x00-\xff]/.test(ch) ? fontSize * 0.56 : fontSize
  }
  return Math.ceil(w)
}

/** 整齐的属性下拉单元（标签在上、控件在下；下拉列表用自绘浮层，避免原生 select 的割裂样式） */
function PropSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (val: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number; width: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)

  const currentIdx = Math.max(0, options.findIndex((o) => o.value === value))
  const currentLabel = options[currentIdx]?.label || value
  const { width: vw, height: vh } = open ? getFixedViewport() : { width: 0, height: 0 }

  const measure = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return false
    const z = getBodyZoom()
    setAnchor({
      left: r.left / z,
      top: r.top / z,
      bottom: r.bottom / z,
      width: Math.max(140, r.width / z),
    })
    return true
  }, [])

  // 展开时量一次锚点，滚动/缩放时跟随
  useLayoutEffect(() => {
    if (!open) return
    if (!measure()) return
    const onMove = () => measure()
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, measure])

  const close = useCallback(() => setOpen(false), [])

  const commitPick = useCallback(
    (val: string) => {
      onChange(val)
      setOpen(false)
    },
    [onChange],
  )

  const openList = useCallback(() => {
    setActiveIdx(currentIdx)
    setOpen(true)
  }, [currentIdx])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openList()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => Math.min(options.length - 1, i + 1))
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(0, i - 1))
      return
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      const opt = options[activeIdx]
      if (opt) commitPick(opt.value)
      else close()
    }
  }

  const wfScale = useWorkflowStore((s) => s.wfCam.scale)
  const menuScale = Math.max(0.68, Math.min(1.06, Number((0.35 + wfScale * 0.65).toFixed(3))))

  const rowH = 30
  const listPadding = 8
  const listH = Math.min(options.length * rowH + listPadding, 244)
  // 宽度按最长选项估算（与触发器宽度取较大值）：三列网格里的触发器很窄，
  // 直接用触发器宽度会裁掉「1080P 全高清」这类长文案，且不同控件宽度不一致显得在跳
  const needW = options.reduce((m, o) => Math.max(m, estimateTextWidth(o.label, 11.5)), 0) + 34
  const visW = anchor ? Math.max(anchor.width, Math.min(240, needW)) : 160
  const boxW = Math.round(visW / menuScale)
  const openAbove = Boolean(anchor && anchor.bottom + 6 + listH * menuScale > vh - 10 && anchor.top > listH + 24)
  const listLeft = anchor ? Math.max(8, Math.min(anchor.left, vw - visW - 8)) : 8
  const listStyle: React.CSSProperties = openAbove
    ? {
        position: 'fixed',
        left: listLeft,
        bottom: Math.max(8, vh - (anchor?.top ?? 0) + 6),
        width: boxW,
        transform: `scale(${menuScale})`,
        transformOrigin: 'bottom left',
      }
    : {
        position: 'fixed',
        left: listLeft,
        top: anchor ? anchor.bottom + 6 : 60,
        width: boxW,
        transform: `scale(${menuScale})`,
        transformOrigin: 'top left',
      }

  return (
    <div className="np-field is-chip">
      <span className="np-label">{label}</span>
      <button
        ref={btnRef}
        type="button"
        className={`np-select-wrap np-select-btn${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={label}
        onClick={(e) => {
          e.stopPropagation()
          if (open) close()
          else openList()
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="np-select-value">{currentLabel}</span>
        <ChevronDown size={12} className="np-select-caret" />
      </button>

      {open &&
        anchor &&
        createPortal(
          <div
            className="ws-v4-root"
            style={{ position: 'fixed', inset: 0, zIndex: 315 }}
            onMouseDown={(e) => {
              e.stopPropagation()
              const target = e.target as HTMLElement
              // 触发器自己负责开合，避免这里先关再被 onClick 重新打开
              if (btnRef.current?.contains(target)) return
              if (!target.closest('.np-dd-pop')) close()
            }}
            onMouseUp={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div className="np-dd-pop" style={listStyle} role="listbox">
              {options.map((opt, idx) => {
                const selected = opt.value === value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`np-dd-row${selected ? ' is-selected' : ''}${idx === activeIdx ? ' is-active' : ''}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      commitPick(opt.value)
                    }}
                  >
                    <span className="np-dd-text">{opt.label}</span>
                    {selected && <Check size={12} className="np-dd-check" />}
                  </button>
                )
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

/** 整齐的开关单元（与下拉/滑块保持完全一致的顶部小标题 + 32px 控件高度） */
function PropToggle({
  label,
  checked,
  onChange,
  stateLabels,
}: {
  label: string
  checked: boolean
  onChange: (next: boolean) => void
  stateLabels?: [string, string]
}) {
  const [onText, offText] = stateLabels || ['已开启', '已关闭']
  return (
    <div className="np-field">
      <span className="np-label">{label}</span>
      <div className="np-toggle-cell" onClick={() => onChange(!checked)}>
        <span className={`np-toggle-state ${checked ? 'is-on' : ''}`}>
          {checked ? onText : offText}
        </span>
        <button
          type="button"
          className={`pika-toggle is-sm ${checked ? 'is-on' : ''}`}
          onClick={(e) => {
            e.stopPropagation()
            onChange(!checked)
          }}
        />
      </div>
    </div>
  )
}

/** 整齐的滑块单元 */
function PropSlider({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  display: string
  onChange: (val: number) => void
}) {
  return (
    <div className="np-field">
      <div className="np-slider-head">
        <span className="np-label">{label}</span>
        <span className="np-slider-val tabular">{display}</span>
      </div>
      <input
        type="range"
        className="np-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}

/** 均分分段器（4 项以内严格等分，5 项及以上用柔和折行胶囊，避免网格空洞） */
function SegBar({
  value,
  options,
  onChange,
}: {
  value: string
  options: Array<{ id: string; label: string }>
  onChange: (id: string) => void
}) {
  if (options.length >= 5) {
    return (
      <div className="pika-seg-bar is-wrap">
        {options.map((opt) => (
          <button
            type="button"
            key={opt.id}
            className={`pika-seg-btn ${value === opt.id ? 'is-on' : ''}`}
            onClick={() => onChange(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="pika-seg-bar" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((opt) => (
        <button
          type="button"
          key={opt.id}
          className={`pika-seg-btn ${value === opt.id ? 'is-on' : ''}`}
          onClick={() => onChange(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

/** 工具是否属于无提示词的纯参数/处理节点 */
const PROMPTLESS_TOOLS = new Set([
  'image.upscale',
  'image.matting',
  'image.control_map',
  'media.extract_frames',
  'image.crop',
  'video.enhance',
  'video.lipsync',
  'video.character_drive',
  'video.face_swap',
  'video.subtitle',
  'video.crop',
  'audio.process',
  'audio.asr',
])

export default function WorkflowToolNodeBody({
  node,
  isExpanded,
  inSources,
  backendModelIds,
  onUpdateParams,
  onPickRefMaterial,
  onOpenSpatialPaint,
  onDragParamWire,
  onProcessSubToolChanged,
  onRun,
  onCancel,
}: Props) {
  const [drawTool, setDrawTool] = useState<DrawToolKind>(null)
  const [brushSize, setBrushSize] = useState<number>(5.5)
  const [hoveredAnnotN, setHoveredAnnotN] = useState<number | null>(null)
  const [srcNaturalSize, setSrcNaturalSize] = useState<OutpaintSize | null>(null)
  // 重打光 60fps 实时本地状态（拖拽光球、滑块或预设动画期间不触发 store 落盘，松手后一次性提交）
  const [relightLiveLights, setRelightLiveLights] = useState<RelightLight[] | null>(null)
  const [activeRelightId, setActiveRelightId] = useState<string>('')
  const relightTweenRef = useRef<number | null>(null)
  const relightLightsRef = useRef<RelightLight[]>([])

  const params = node.params
  const toolDef: AtomicToolDef | undefined = node.toolId ? findToolById(node.toolId) : undefined
  const toolId = toolDef?.id || node.toolId || 'image.generate'
  const isProcess = isProcessTool(node.toolId)
  const activeSubTool = isProcess ? resolveProcessSubTool(node.toolId, params?.extra?.subTool) : undefined
  const isOutpaintStage = Boolean(isProcess && isExpanded && activeSubTool?.id === 'outpaint' && node.kind === 'IMAGE')
  const isCropStage = Boolean(isProcess && isExpanded && activeSubTool?.id === 'crop')
  const isRelightStage = Boolean(isProcess && isExpanded && activeSubTool?.id === 'relight' && node.kind === 'IMAGE')

  const persistedRelightLights = useMemo(
    () => parseRelightLights(params?.extra?.relightSpots),
    [params?.extra?.relightSpots],
  )
  const effectiveRelightLights = relightLiveLights ?? persistedRelightLights
  relightLightsRef.current = effectiveRelightLights
  const effectiveActiveRelightId = useMemo(() => {
    if (effectiveRelightLights.some((l) => l.id === activeRelightId)) return activeRelightId
    return effectiveRelightLights[0]?.id || ''
  }, [effectiveRelightLights, activeRelightId])

  useEffect(() => {
    return () => {
      if (relightTweenRef.current) window.cancelAnimationFrame(relightTweenRef.current)
    }
  }, [])

  // 切离重打光时清理本地动画与临时态
  useEffect(() => {
    if (!isRelightStage) {
      if (relightTweenRef.current) {
        window.cancelAnimationFrame(relightTweenRef.current)
        relightTweenRef.current = null
      }
      setRelightLiveLights(null)
    }
  }, [isRelightStage])

  // 收起节点或切离局部编辑 / 视频编辑时自动退出原位绘制模式
  useEffect(() => {
    if (!isExpanded || !isProcess || activeSubTool?.id !== 'edit') {
      setDrawTool(null)
      setHoveredAnnotN(null)
    }
  }, [isExpanded, isProcess, activeSubTool?.id])

  // 绘制模式下按 Esc 优先退出绘制模式，不顺手收起整个编辑面板
  useEffect(() => {
    if (!drawTool) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setDrawTool(null)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [drawTool])

  // 处理节点尚未生成产物时，若已接入上游底图 / 源视频，在主视口直接回显以便调参预览
  const processSourcePreview = useMemo(() => {
    if (!isProcess || (node.status === 'done' && node.outputUrl)) return null
    const bindings = resolveInputBindings(node, inSources)
    const primary = bindings[0]?.nodes?.[0]
    if (!primary?.outputUrl) return null
    return primary
  }, [isProcess, node, inSources])

  const outpaintImageUrl =
    node.status === 'done' && node.outputUrl
      ? node.outputUrl
      : processSourcePreview?.outputUrl || null
  const outpaintImageTitle =
    node.status === 'done' && node.outputUrl ? node.title : processSourcePreview?.title

  // 源图 URL 切换时重置自然尺寸缓存，等待新图 onLoad 回填真实像素尺寸
  useEffect(() => {
    setSrcNaturalSize(null)
  }, [outpaintImageUrl])

  const outpaintResolved = useMemo(() => {
    if (!isOutpaintStage || !params) return null
    return resolveOutpaintState((params.extra || {}) as Record<string, unknown>, srcNaturalSize)
  }, [isOutpaintStage, params, srcNaturalSize])

  const cropResolved = useMemo(() => {
    if (!isCropStage || !params) return null
    return resolveCropState((params.extra || {}) as Record<string, unknown>, srcNaturalSize)
  }, [isCropStage, params, srcNaturalSize])

  if (!params) return null

  const models: ModelCatalogItem[] = getModelsForTool(toolId, backendModelIds)
  const currentModel = models.find((m) => m.id === params.model) || findModelCatalogItem(params.model)
  const isLocalUtility = toolDef?.tier === 'L0'
  const extra = params.extra || {}
  const setExtra = (key: string, val: string | number | boolean) =>
    onUpdateParams({ extra: { ...extra, [key]: val } })
  const updateExtraBatch = (patch: Record<string, unknown>) =>
    onUpdateParams({ extra: { ...extra, ...patch } })

  const editAnnotations = parseEditAnnotations(extra.annotations)
  const areaAnnotationCount = editAnnotations.filter((a) => a.kind === 'brush' || a.kind === 'box').length
  const editInvertMask = Boolean(extra.editInvertMask) && areaAnnotationCount > 0

  /** 新增一条主视口标注，并把对应 [区域N]/[框N]/[点N] 标记回传到提示词框 */
  const handleAddAnnotation = (draft: Omit<EditAnnotation, 'id' | 'n' | 'color'>) => {
    const existing = parseEditAnnotations(extra.annotations)
    const nextN = existing.reduce((mx, a) => Math.max(mx, a.n), 0) + 1
    const color = ANNOTATION_COLORS[(nextN - 1) % ANNOTATION_COLORS.length]
    const created: EditAnnotation = {
      id: `an_${Date.now().toString(36)}_${nextN}`,
      n: nextN,
      color,
      ...draft,
    }
    const token = annotationTokenOf(created)
    onUpdateParams({
      prompt: appendAnnotationToken(params.prompt || '', token),
      extra: { ...extra, annotations: [...existing, created] },
    })
  }

  /** 删除指定 id 的单条画布标注（图像悬浮左上角 × 触发），同步移除提示词中的对应标记 */
  const handleDeleteAnnotation = (annotId: string) => {
    const existing = parseEditAnnotations(extra.annotations)
    const target = existing.find((a) => a.id === annotId)
    if (!target) return
    const nextList = existing.filter((a) => a.id !== annotId)
    const hasArea = nextList.some((a) => a.kind === 'brush' || a.kind === 'box')
    if (hoveredAnnotN === target.n) setHoveredAnnotN(null)
    onUpdateParams({
      prompt: removeAnnotationToken(params.prompt || '', target.n),
      extra: { ...extra, annotations: nextList, editInvertMask: hasArea ? Boolean(extra.editInvertMask) : false },
    })
  }

  /** 切换反选状态（仅对涂抹与框选区域生效：选中涂鸦以外的所有区域） */
  const handleToggleInvertMask = () => {
    if (areaAnnotationCount === 0) return
    onUpdateParams({
      extra: { ...extra, editInvertMask: !editInvertMask },
    })
  }

  /** 智能扩图一键重置：恢复原图比例与居中 1.25× 取景框 */
  const handleResetOutpaint = () => {
    const src = resolveSourceSize(srcNaturalSize)
    const srcAspect = src.w / src.h
    const nextFrame = computeDefaultOutpaintFrame(srcAspect, srcAspect)
    updateExtraBatch({
      outpaintRatio: 'original',
      outpaintWidth: clampOutpaintPx(src.w),
      outpaintHeight: clampOutpaintPx(src.h),
      outpaintFrame: nextFrame,
      outpaintExpand: analyzeOutpaintFrame(nextFrame).expand,
    })
  }

  /** 画面裁切一键重置：恢复自由全幅、0° 旋转、无翻转 */
  const handleResetCrop = () => {
    updateExtraBatch({
      cropRatio: 'free',
      cropRotate: 0,
      cropFlipH: false,
      cropFlipV: false,
      cropRect: { x: 0, y: 0, w: 1, h: 1 },
    })
  }

  /** 重打光：60fps 实时更新（内存态） */
  const handleLiveUpdateRelight = (id: string, patch: Partial<RelightLight>) => {
    if (relightTweenRef.current) {
      window.cancelAnimationFrame(relightTweenRef.current)
      relightTweenRef.current = null
    }
    const base = relightLightsRef.current
    const next = base.map((l) => (l.id === id ? { ...l, ...patch } : l))
    relightLightsRef.current = next
    setRelightLiveLights(next)
  }

  /** 重打光：结束拖拽 / 点击色块时一次性提交并落盘 */
  const handleCommitRelight = (id: string, patch: Partial<RelightLight>) => {
    if (relightTweenRef.current) {
      window.cancelAnimationFrame(relightTweenRef.current)
      relightTweenRef.current = null
    }
    const base = relightLightsRef.current
    const next = base.map((l) => (l.id === id ? { ...l, ...patch } : l))
    relightLightsRef.current = next
    setRelightLiveLights(null)
    updateExtraBatch({ relightPreset: 'custom', relightSpots: next })
  }

  /** 重打光：增删光源列表并即时更新选中项 */
  const handleReplaceRelightLights = (nextLights: RelightLight[], nextActiveId?: string) => {
    if (relightTweenRef.current) {
      window.cancelAnimationFrame(relightTweenRef.current)
      relightTweenRef.current = null
    }
    relightLightsRef.current = nextLights
    setRelightLiveLights(null)
    if (nextActiveId) setActiveRelightId(nextActiveId)
    updateExtraBatch({ relightPreset: 'custom', relightSpots: nextLights })
  }

  /** 重打光：点击方向快捷预设时，沿球面最短弧线平滑插值到位（340ms ease-out-cubic） */
  const handleAnimateRelightTo = (id: string, targetAzimuth: number, targetElevation: number) => {
    if (relightTweenRef.current) {
      window.cancelAnimationFrame(relightTweenRef.current)
      relightTweenRef.current = null
    }
    const startLights = relightLightsRef.current
    const target = startLights.find((l) => l.id === id)
    if (!target) return
    const startAz = target.azimuth
    const startEl = target.elevation
    const dAz = shortestAngleDelta(startAz, targetAzimuth)
    const dEl = targetElevation - startEl
    if (Math.abs(dAz) < 0.5 && Math.abs(dEl) < 0.5) return

    const startT = performance.now()
    const dur = 340
    const step = (now: number) => {
      const t = clampNum((now - startT) / dur, 0, 1)
      const ease = 1 - Math.pow(1 - t, 3)
      const curAz = wrapAzimuth(startAz + dAz * ease)
      const curEl = Math.round(clampNum(startEl + dEl * ease, -90, 90))
      const next = relightLightsRef.current.map((l) =>
        l.id === id ? { ...l, azimuth: curAz, elevation: curEl } : l,
      )
      relightLightsRef.current = next
      if (t < 1) {
        setRelightLiveLights(next)
        relightTweenRef.current = window.requestAnimationFrame(step)
      } else {
        relightTweenRef.current = null
        const snapped = relightLightsRef.current.map((l) =>
          l.id === id ? { ...l, azimuth: targetAzimuth, elevation: targetElevation } : l,
        )
        relightLightsRef.current = snapped
        setRelightLiveLights(null)
        updateExtraBatch({ relightPreset: 'custom', relightSpots: snapped })
      }
    }
    relightTweenRef.current = window.requestAnimationFrame(step)
  }

  /** 撤销最后一条标注并同步清理提示词中的对应标记 */
  const handleUndoAnnotation = () => {
    const existing = parseEditAnnotations(extra.annotations)
    if (!existing.length) return
    const removed = existing[existing.length - 1]
    const nextList = existing.slice(0, -1)
    const hasArea = nextList.some((a) => a.kind === 'brush' || a.kind === 'box')
    onUpdateParams({
      prompt: removeAnnotationToken(params.prompt || '', removed.n),
      extra: { ...extra, annotations: nextList, editInvertMask: hasArea ? Boolean(extra.editInvertMask) : false },
    })
  }

  /** 清空全部标注并清理提示词中的全部标注标记 */
  const handleClearAnnotations = () => {
    setHoveredAnnotN(null)
    onUpdateParams({
      prompt: stripAllAnnotationTokens(params.prompt || ''),
      extra: { ...extra, annotations: [], editInvertMask: false },
    })
  }

  /** 提示词变更：若用户删除了某个 [区域N]/[框N]/[点N] 芯片，同步擦除主视口对应标注 */
  const handleEditPromptChange = (nextPrompt: string) => {
    const existing = parseEditAnnotations(extra.annotations)
    if (existing.length > 0) {
      const aliveNs = extractAnnotationNumbers(nextPrompt)
      const filtered = existing.filter((a) => aliveNs.has(a.n))
      if (filtered.length !== existing.length) {
        const hasArea = filtered.some((a) => a.kind === 'brush' || a.kind === 'box')
        onUpdateParams({
          prompt: nextPrompt,
          extra: {
            ...extra,
            annotations: filtered,
            editInvertMask: hasArea ? Boolean(extra.editInvertMask) : false,
          },
        })
        return
      }
    }
    onUpdateParams({ prompt: nextPrompt })
  }

  const processPreviewStyle = isProcess ? buildProcessPreviewStyle(node, isExpanded) : undefined

  /** 接入参数：把素材接到指定参数上（复用或新建上游源节点并连线） */
  const bindInput = (key: string, material: WorkspaceNode) => {
    useWorkflowStore.getState().bindToolNodeInput(node.id, key, material)
  }
  const unbindInput = (key: string, srcNodeId: string) => {
    useWorkflowStore.getState().unbindToolNodeInput(node.id, key, srcNodeId)
  }

  /* ---------- 1. 模态化媒体预览视口 ---------- */
  const renderPlaceholder = () => {
    if (node.kind === 'VIDEO') {
      return (
        <div className="krea-placeholder">
          <Video size={22} strokeWidth={1.6} style={{ color: MODALITY_COLOR.VIDEO }} />
          <span>视频结果将呈现在此</span>
          <span className="krea-ph-spec tabular">
            {params.ratio} · {params.resolution} · {params.durationSec || 5}s
          </span>
        </div>
      )
    }
    if (node.kind === '3D') {
      return (
        <div className="krea-placeholder">
          <Box size={22} strokeWidth={1.6} style={{ color: MODALITY_COLOR['3D'] }} />
          <span>3D 网格预览视口</span>
          <span className="krea-ph-spec tabular">
            {String(extra.format || 'GLB')} · {String(extra.polyTier || '标准 100K')}
          </span>
        </div>
      )
    }
    if (node.kind === 'AUDIO') {
      return (
        <div className="krea-placeholder">
          <div className="audio-wave-ph" aria-hidden="true">
            {[14, 24, 34, 20, 38, 28, 16, 30, 22, 12].map((h, i) => (
              <span key={i} style={{ height: h }} />
            ))}
          </div>
          <span>音频波形将呈现在此</span>
        </div>
      )
    }
    if (node.kind === 'DOCUMENT') {
      return (
        <div className="krea-placeholder is-doc">
          <div className="doc-lines-ph" aria-hidden="true">
            <span style={{ width: '68%' }} />
            <span style={{ width: '92%' }} />
            <span style={{ width: '80%' }} />
            <span style={{ width: '54%' }} />
          </div>
          <span>文本 / 结构化结果将呈现在此</span>
        </div>
      )
    }
    return (
      <div className="krea-placeholder">
        <ImageIcon size={22} strokeWidth={1.6} style={{ color: MODALITY_COLOR.IMAGE }} />
        <span>画面结果将呈现在此</span>
        <span className="krea-ph-spec tabular">
          {params.ratio} · {params.resolution}
        </span>
      </div>
    )
  }

  /* ---------- 4. 分品类整齐参数网格（严格 2 列对齐） ---------- */
  const renderToolSpecificParams = () => {
    switch (toolId) {
      case 'image.generate':
        return <MediaSettingsButton kind="image" params={params} onUpdate={onUpdateParams} />

      case 'image.edit':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '涂抹重绘'}
              options={[
                { id: '涂抹重绘', label: '涂抹重绘' },
                { id: '擦除去物', label: '擦除去物' },
                { id: 'AI 重打光', label: 'AI 重打光' },
                { id: '智能扩图', label: '智能扩图' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="输出画幅"
                value={params.ratio || '16:9'}
                options={[
                  { value: 'original', label: '跟随底图' },
                  { value: '16:9', label: '16:9' },
                  { value: '9:16', label: '9:16' },
                  { value: '1:1', label: '1:1' },
                ]}
                onChange={(v) => onUpdateParams({ ratio: v })}
              />
              <PropSlider
                label="重绘幅度"
                value={Number(extra.denoise ?? 70)}
                min={20}
                max={100}
                step={5}
                display={`${Number(extra.denoise ?? 70)}%`}
                onChange={(v) => setExtra('denoise', v)}
              />
            </div>
          </div>
        )

      case 'image.upscale':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '2x 超分'}
              options={[
                { id: '2x 超分', label: '2x 超分' },
                { id: '4x 精修', label: '4x 精修' },
                { id: '去噪修复', label: '去噪修复' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="细节重塑强度"
                value={Number(extra.creativity ?? 35)}
                min={0}
                max={100}
                step={5}
                display={`${Number(extra.creativity ?? 35)}%`}
                onChange={(v) => setExtra('creativity', v)}
              />
              <PropToggle
                label="人像面部精修"
                checked={Boolean(extra.faceEnhance ?? true)}
                onChange={(v) => setExtra('faceEnhance', v)}
              />
            </div>
          </div>
        )

      case 'image.matting':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '主体去背'}
              options={[
                { id: '主体去背', label: '主体去背' },
                { id: '人像发丝', label: '人像发丝' },
                { id: 'Alpha 蒙版', label: 'Alpha 蒙版' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="输出格式"
                value={String(extra.format || 'PNG 透明')}
                options={[
                  { value: 'PNG 透明', label: 'PNG 透明底' },
                  { value: '黑白 Mask', label: '黑白蒙版' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
              <PropToggle
                label="边缘柔和羽化"
                checked={Boolean(extra.feather ?? true)}
                onChange={(v) => setExtra('feather', v)}
              />
            </div>
          </div>
        )

      case 'image.control_map':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '深度图'}
              options={[
                { id: '深度图', label: '深度图' },
                { id: '线稿', label: '线稿' },
                { id: '骨骼姿态', label: '骨骼姿态' },
                { id: '法线', label: '法线' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="提取精度"
                value={params.resolution || '2K'}
                options={[
                  { value: '1K', label: '1024px 极速' },
                  { value: '2K', label: '2048px 高精' },
                ]}
                onChange={(v) => onUpdateParams({ resolution: v })}
              />
              <PropToggle
                label="反相输出"
                checked={Boolean(extra.invert ?? false)}
                onChange={(v) => setExtra('invert', v)}
              />
            </div>
          </div>
        )

      case 'media.extract_frames':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '首帧'}
              options={[
                { id: '首帧', label: '提取首帧' },
                { id: '尾帧', label: '提取尾帧' },
                { id: '等间隔关键帧', label: '关键帧序列' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="导出格式"
                value={String(extra.format || 'PNG')}
                options={[
                  { value: 'PNG', label: 'PNG 无损' },
                  { value: 'JPG', label: 'JPG 轻量' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
              {params.subMode === '等间隔关键帧' ? (
                <PropSelect
                  label="抽帧间隔"
                  value={String(extra.intervalSec || '1')}
                  options={[
                    { value: '0.5', label: '每 0.5 秒' },
                    { value: '1', label: '每 1 秒' },
                    { value: '2', label: '每 2 秒' },
                  ]}
                  onChange={(v) => setExtra('intervalSec', v)}
                />
              ) : (
                <div className="np-field">
                  <span className="np-label">处理方式</span>
                  <div className="np-info-cell">
                    <span className="np-static-val">本地零成本直抽</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )

      case 'image.crop':
        return (
          <div className="np-section">
            <SegBar
              value={params.ratio || '16:9'}
              options={[
                { id: '16:9', label: '16:9' },
                { id: '9:16', label: '9:16' },
                { id: '1:1', label: '1:1' },
                { id: '4:3', label: '4:3' },
              ]}
              onChange={(v) => onUpdateParams({ ratio: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="构图裁切策略"
                value={String(extra.strategy || 'center')}
                options={[
                  { value: 'center', label: '画面居中' },
                  { value: 'smart', label: '智能主体居中' },
                ]}
                onChange={(v) => setExtra('strategy', v)}
              />
              <PropSelect
                label="输出格式"
                value={String(extra.format || 'PNG')}
                options={[
                  { value: 'PNG', label: 'PNG' },
                  { value: 'WebP', label: 'WebP' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
            </div>
          </div>
        )

      case 'video.generate':
        return <MediaSettingsButton kind="video" params={params} onUpdate={onUpdateParams} />

      case 'video.edit':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '局部增删改'}
              options={[
                { id: '局部增删改', label: '局部增删改' },
                { id: '全片风格重绘', label: '风格重绘' },
                { id: '运镜重定向', label: '运镜重定向' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="重绘幅度"
                value={Number(extra.strength ?? 65)}
                min={20}
                max={100}
                step={5}
                display={`${Number(extra.strength ?? 65)}%`}
                onChange={(v) => setExtra('strength', v)}
              />
              <PropToggle
                label="保留原始音轨"
                checked={Boolean(extra.keepAudio ?? true)}
                onChange={(v) => setExtra('keepAudio', v)}
              />
            </div>
          </div>
        )

      case 'video.enhance':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '2x 超分'}
              options={[
                { id: '2x 超分', label: '2x 超分' },
                { id: '4x 超分', label: '4x 超分' },
                { id: '补帧 60fps', label: '补帧 60fps' },
                { id: '超分 + 补帧', label: '超分+补帧' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="目标帧率"
                value={String(extra.fps || '60')}
                options={[
                  { value: '30', label: '30 fps' },
                  { value: '60', label: '60 fps 丝滑' },
                ]}
                onChange={(v) => setExtra('fps', v)}
              />
              <PropToggle
                label="去闪烁防抖"
                checked={Boolean(extra.deflicker ?? true)}
                onChange={(v) => setExtra('deflicker', v)}
              />
            </div>
          </div>
        )

      case 'video.lipsync':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '对白口型'}
              options={[
                { id: '对白口型', label: '对白口型' },
                { id: '旁白配音', label: '旁白配音' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="表情同步强度"
                value={Number(extra.syncStrength ?? 80)}
                min={30}
                max={100}
                step={5}
                display={`${Number(extra.syncStrength ?? 80)}%`}
                onChange={(v) => setExtra('syncStrength', v)}
              />
              <PropToggle
                label="唇齿高清增强"
                checked={Boolean(extra.mouthHd ?? true)}
                onChange={(v) => setExtra('mouthHd', v)}
              />
            </div>
          </div>
        )

      case 'video.character_drive':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '动作迁移'}
              options={[
                { id: '动作迁移', label: '动作迁移' },
                { id: '场景内角色替换', label: '场景内角色替换' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="姿态跟随度"
                value={Number(extra.poseWeight ?? 85)}
                min={30}
                max={100}
                step={5}
                display={`${Number(extra.poseWeight ?? 85)}%`}
                onChange={(v) => setExtra('poseWeight', v)}
              />
              <PropToggle
                label="继承原片光影"
                checked={Boolean(extra.relight ?? true)}
                onChange={(v) => setExtra('relight', v)}
              />
            </div>
          </div>
        )

      case 'video.face_swap':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '单人换脸'}
              options={[
                { id: '单人换脸', label: '单人换脸' },
                { id: '保留光影增强', label: '光影增强融合' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="身份相似度"
                value={Number(extra.faceWeight ?? 90)}
                min={40}
                max={100}
                step={5}
                display={`${Number(extra.faceWeight ?? 90)}%`}
                onChange={(v) => setExtra('faceWeight', v)}
              />
              <PropToggle
                label="保留微表情"
                checked={Boolean(extra.keepExpr ?? true)}
                onChange={(v) => setExtra('keepExpr', v)}
              />
            </div>
          </div>
        )

      case 'video.subtitle':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '中文字幕'}
              options={[
                { id: '中文字幕', label: '中文字幕' },
                { id: '双语字幕', label: '中英双语' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="字幕样式"
                value={String(extra.style || 'cinema')}
                options={[
                  { value: 'cinema', label: '电影白字细影' },
                  { value: 'bar', label: '半透黑底条' },
                  { value: 'bold', label: '短剧粗描边' },
                ]}
                onChange={(v) => setExtra('style', v)}
              />
              <PropSelect
                label="排版位置"
                value={String(extra.pos || 'bottom')}
                options={[
                  { value: 'bottom', label: '底部安全区' },
                  { value: 'lower3', label: '画面下三分线' },
                ]}
                onChange={(v) => setExtra('pos', v)}
              />
            </div>
          </div>
        )

      case 'video.crop':
        return (
          <div className="np-section">
            <SegBar
              value={params.ratio || '9:16'}
              options={[
                { id: '9:16', label: '9:16 竖屏' },
                { id: '16:9', label: '16:9 横屏' },
                { id: '1:1', label: '1:1 方形' },
              ]}
              onChange={(v) => onUpdateParams({ ratio: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="重构策略"
                value={String(extra.track || 'subject')}
                options={[
                  { value: 'subject', label: 'AI 主体追踪' },
                  { value: 'center', label: '固定居中裁切' },
                ]}
                onChange={(v) => setExtra('track', v)}
              />
              <PropSelect
                label="边缘补齐"
                value={String(extra.pad || 'none')}
                options={[
                  { value: 'none', label: '直接裁切' },
                  { value: 'blur', label: '高斯模糊背景' },
                ]}
                onChange={(v) => setExtra('pad', v)}
              />
            </div>
          </div>
        )

      case 'threed.generate':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '图生 3D'}
              options={[
                { id: '图生 3D', label: '图生 3D' },
                { id: '文生 3D', label: '文生 3D' },
                { id: '高精度网格', label: '高精度网格' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="导出格式"
                value={String(extra.format || 'GLB')}
                options={[
                  { value: 'GLB', label: 'GLB（通用）' },
                  { value: 'OBJ', label: 'OBJ' },
                  { value: 'FBX', label: 'FBX（骨骼）' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
              <PropSelect
                label="网格面数"
                value={String(extra.polyTier || '标准 100K')}
                options={[
                  { value: '低模 30K', label: '低模 30K' },
                  { value: '标准 100K', label: '标准 100K' },
                  { value: '影视 300K', label: '影视 300K' },
                ]}
                onChange={(v) => setExtra('polyTier', v)}
              />
            </div>
            <PropToggle
              label="生成 4K PBR 材质贴图"
              checked={Boolean(extra.pbr ?? true)}
              onChange={(v) => setExtra('pbr', v)}
            />
          </div>
        )

      case 'audio.tts':
        return (
          <div className="np-grid-2">
            <PropSelect
              label="角色音色"
              value={String(extra.voice || '默认旁白')}
              options={[
                { value: '默认旁白', label: '沉稳旁白' },
                { value: '青年男声', label: '青年男声' },
                { value: '温柔女声', label: '温柔女声' },
                { value: '磁性大叔', label: '磁性大叔' },
                { value: '参考克隆', label: '使用克隆样本' },
              ]}
              onChange={(v) => setExtra('voice', v)}
            />
            <PropSelect
              label="情绪基调"
              value={String(extra.emotion || '自然')}
              options={[
                { value: '自然', label: '自然平实' },
                { value: '悬疑', label: '低沉悬疑' },
                { value: '激昂', label: '高燃激昂' },
                { value: '温情', label: '轻柔温情' },
              ]}
              onChange={(v) => setExtra('emotion', v)}
            />
            <PropSlider
              label="语速倍率"
              value={Number(extra.speed ?? 1.0)}
              min={0.7}
              max={1.5}
              step={0.1}
              display={`${Number(extra.speed ?? 1.0).toFixed(1)}x`}
              onChange={(v) => setExtra('speed', v)}
            />
            <PropSelect
              label="采样率"
              value={String(extra.sampleRate || '48kHz')}
              options={[
                { value: '24kHz', label: '24 kHz' },
                { value: '48kHz', label: '48 kHz 影视' },
              ]}
              onChange={(v) => setExtra('sampleRate', v)}
            />
          </div>
        )

      case 'audio.music':
        return (
          <div className="np-grid-2">
            <PropSelect
              label="曲目时长"
              value={String(params.durationSec || 30)}
              options={[
                { value: '15', label: '15 秒片段' },
                { value: '30', label: '30 秒配乐' },
                { value: '60', label: '60 秒主题' },
                { value: '120', label: '120 秒完整' },
              ]}
              onChange={(v) => onUpdateParams({ durationSec: Number(v) })}
            />
            <PropSelect
              label="节奏 BPM"
              value={String(extra.bpm || 'auto')}
              options={[
                { value: 'auto', label: '自动匹配' },
                { value: '75', label: '舒缓 75 BPM' },
                { value: '110', label: '中速 110 BPM' },
                { value: '140', label: '紧迫 140 BPM' },
              ]}
              onChange={(v) => setExtra('bpm', v)}
            />
            <PropToggle
              label="音频模式"
              stateLabels={['纯器乐', '含人声']}
              checked={Boolean(extra.instrumental ?? true)}
              onChange={(v) => setExtra('instrumental', v)}
            />
            <PropSelect
              label="导出格式"
              value={String(extra.format || 'WAV')}
              options={[
                { value: 'WAV', label: 'WAV 母带' },
                { value: 'MP3', label: 'MP3 320k' },
              ]}
              onChange={(v) => setExtra('format', v)}
            />
          </div>
        )

      case 'audio.sfx':
        return (
          <div className="np-grid-2">
            <PropSelect
              label="音效时长"
              value={String(params.durationSec || 5)}
              options={[
                { value: '3', label: '3 秒' },
                { value: '5', label: '5 秒' },
                { value: '10', label: '10 秒' },
                { value: '0', label: '自动对齐视频' },
              ]}
              onChange={(v) => onUpdateParams({ durationSec: Number(v) })}
            />
            <PropSelect
              label="候选变体"
              value={String(extra.count || 2)}
              options={[
                { value: '1', label: '1 条' },
                { value: '2', label: '2 条' },
                { value: '4', label: '4 条' },
              ]}
              onChange={(v) => setExtra('count', Number(v))}
            />
          </div>
        )

      case 'audio.process':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '智能降噪'}
              options={[
                { id: '智能降噪', label: '智能降噪' },
                { id: '人声伴奏分离', label: '人声分离' },
                { id: '响度标准化', label: '响度标准' },
                { id: '时长对齐', label: '时长对齐' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="目标响度"
                value={String(extra.lufs || '-14 LUFS')}
                options={[
                  { value: '-14 LUFS', label: '-14 LUFS（流媒体）' },
                  { value: '-16 LUFS', label: '-16 LUFS（播客）' },
                  { value: '-23 LUFS', label: '-23 LUFS（广电）' },
                ]}
                onChange={(v) => setExtra('lufs', v)}
              />
              <PropSelect
                label="输出格式"
                value={String(extra.format || 'WAV')}
                options={[
                  { value: 'WAV', label: 'WAV 无损' },
                  { value: 'MP3', label: 'MP3 320k' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
            </div>
          </div>
        )

      case 'text.llm':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '自由指令'}
              options={[
                { id: '自由指令', label: '自由指令' },
                { id: '反推提示词', label: '反推提示词' },
                { id: '拆解分镜', label: '拆解分镜' },
                { id: '翻译润色', label: '翻译润色' },
                { id: '一致性核查', label: '一致性核查' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="输出格式"
                value={String(extra.outFmt || 'markdown')}
                options={[
                  { value: 'markdown', label: 'Markdown 文档' },
                  { value: 'prompt', label: '纯提示词文本' },
                  { value: 'json', label: '结构化 JSON' },
                ]}
                onChange={(v) => setExtra('outFmt', v)}
              />
              <PropSelect
                label="推理深度"
                value={String(extra.depth || 'standard')}
                options={[
                  { value: 'fast', label: '极速直出' },
                  { value: 'standard', label: '标准创作' },
                  { value: 'deep', label: '深度推理' },
                ]}
                onChange={(v) => setExtra('depth', v)}
              />
            </div>
          </div>
        )

      case 'audio.asr':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '带时间码字幕'}
              options={[
                { id: '带时间码字幕', label: '时间码字幕' },
                { id: '纯文本逐字稿', label: '纯逐字稿' },
                { id: '双语转录', label: '双语转录' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="源语种"
                value={String(extra.lang || 'auto')}
                options={[
                  { value: 'auto', label: '自动检测' },
                  { value: 'zh', label: '中文' },
                  { value: 'en', label: '英文' },
                  { value: 'ja', label: '日文' },
                ]}
                onChange={(v) => setExtra('lang', v)}
              />
              <PropToggle
                label="区分说话人"
                checked={Boolean(extra.diarize ?? true)}
                onChange={(v) => setExtra('diarize', v)}
              />
            </div>
          </div>
        )

      default:
        return null
    }
  }

  const showPromptBox = !PROMPTLESS_TOOLS.has(toolId)

  return (
    <>
      {/* 顶部结果预览视口：图像 / 视频生成按所选宽高比渲染；智能扩图 / 画面裁切 / 重打光展开时切为独立交互舞台 */}
      <div
        className={`krea-viewport${isMediaGenTool(toolId) ? ' is-media-ratio' : ''}${isOutpaintStage ? ' is-outpaint-stage' : ''}${isCropStage ? ' is-crop-stage' : ''}${isRelightStage ? ' is-relight-stage' : ''}`}
        style={isMediaGenTool(toolId) ? { aspectRatio: mediaAspectCss(params.ratio) } : undefined}
      >
        {node.status === 'running' ? (
          <div className="krea-running">
            <div className="krea-running-head">
              <ModelBrandIcon vendor={currentModel?.vendor} modelId={params.model} size={16} />
              <span>生成中 · {currentModel?.shortName || params.model}</span>
              <span className="krea-running-pct tabular">{Math.round(node.progress || 30)}%</span>
            </div>
            <div className="krea-prog-bar">
              <div className="krea-prog-fill" style={{ width: `${Math.max(8, Math.min(100, node.progress || 30))}%` }} />
            </div>
            <button
              type="button"
              className="pill-btn"
              style={{ height: 26, fontSize: 11 }}
              onClick={(e) => {
                e.stopPropagation()
                onCancel()
              }}
            >
              取消
            </button>
          </div>
        ) : node.status === 'error' ? (
          <div className="krea-error-box">
            <strong style={{ fontSize: 12 }}>生成失败</strong>
            <span
              title={node.errorMsg || ''}
              style={{
                fontSize: 11,
                opacity: 0.9,
                maxWidth: 250,
                lineHeight: 1.4,
                textAlign: 'center',
                whiteSpace: 'normal',
                wordBreak: 'break-word',
                display: '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {node.errorMsg || '请检查配置或切换模型重试'}
            </span>
            <button
              type="button"
              className="dark-cta"
              style={{ height: 27, fontSize: 11 }}
              onClick={(e) => {
                e.stopPropagation()
                onRun()
              }}
            >
              重试运行
            </button>
          </div>
        ) : isOutpaintStage ? (
          <OutpaintViewportStage
            node={node}
            imageUrl={outpaintImageUrl}
            imageTitle={outpaintImageTitle}
            srcNaturalSize={srcNaturalSize}
            onSrcNaturalSize={setSrcNaturalSize}
            onUpdateExtra={updateExtraBatch}
          />
        ) : isCropStage ? (
          <CropViewportStage
            node={node}
            imageUrl={outpaintImageUrl}
            imageTitle={outpaintImageTitle}
            srcNaturalSize={srcNaturalSize}
            smartTrack={node.kind === 'VIDEO' ? Boolean(extra.smartTrack ?? true) : false}
            onSrcNaturalSize={setSrcNaturalSize}
            onUpdateExtra={updateExtraBatch}
          />
        ) : isRelightStage ? (
          <RelightViewportStage
            lights={effectiveRelightLights}
            activeLightId={effectiveActiveRelightId}
            imageUrl={outpaintImageUrl}
            imageTitle={outpaintImageTitle}
            srcNaturalSize={srcNaturalSize}
            onSrcNaturalSize={setSrcNaturalSize}
            onSelectLight={setActiveRelightId}
            onLiveUpdateLight={handleLiveUpdateRelight}
            onCommitLight={handleCommitRelight}
          />
        ) : node.status === 'done' && node.outputUrl ? (
          <>
            {node.kind === 'VIDEO' ? (
              <video
                src={node.outputUrl}
                controls
                playsInline
                preload="metadata"
                style={processPreviewStyle}
                onClick={(e) => e.stopPropagation()}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget
                  if (v.videoWidth > 0 && v.videoHeight > 0) {
                    setSrcNaturalSize({ w: v.videoWidth, h: v.videoHeight })
                  }
                }}
              />
            ) : (
              <img
                src={node.outputUrl}
                alt={node.title}
                loading="lazy"
                decoding="async"
                style={processPreviewStyle}
                onLoad={(e) => {
                  const im = e.currentTarget
                  if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                    setSrcNaturalSize({ w: im.naturalWidth, h: im.naturalHeight })
                  }
                }}
              />
            )}
            {node.savedInLib && <span className="vp-bottom-tag">已存素材</span>}
          </>
        ) : processSourcePreview ? (
          <>
            {node.kind === 'VIDEO' ? (
              <video
                src={processSourcePreview.outputUrl}
                controls
                playsInline
                preload="metadata"
                style={processPreviewStyle}
                onClick={(e) => e.stopPropagation()}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget
                  if (v.videoWidth > 0 && v.videoHeight > 0) {
                    setSrcNaturalSize({ w: v.videoWidth, h: v.videoHeight })
                  }
                }}
              />
            ) : (
              <img
                src={processSourcePreview.outputUrl}
                alt={processSourcePreview.title}
                loading="lazy"
                decoding="async"
                style={processPreviewStyle}
                onLoad={(e) => {
                  const im = e.currentTarget
                  if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                    setSrcNaturalSize({ w: im.naturalWidth, h: im.naturalHeight })
                  }
                }}
              />
            )}
            <span className="vp-bottom-tag is-source">源素材预览</span>
          </>
        ) : (
          renderPlaceholder()
        )}
        {isProcess && (
          <ProcessViewportOverlay
            node={node}
            isExpanded={isExpanded}
            drawTool={drawTool}
            brushSize={brushSize}
            hoveredAnnotN={hoveredAnnotN}
            invertMask={editInvertMask}
            onAddAnnotation={handleAddAnnotation}
            onDeleteAnnotation={handleDeleteAnnotation}
            onHoverAnnotation={setHoveredAnnotN}
            onToggleInvertMask={handleToggleInvertMask}
            onUpdateExtra={updateExtraBatch}
          />
        )}
      </div>

      {/* 接入参数：卡片的第一块分区，收起态也留一行摘要（入边终点锚在它的端口圆点上）；
          展开后的参数行夹在摘要栏与提示词区之间，整张卡片只用横线分区 */}
      <InputParamsMenu
        node={node}
        upstream={inSources}
        cardExpanded={isExpanded}
        onBind={bindInput}
        onUnbind={unbindInput}
        onPaint={onOpenSpatialPaint}
        onDragParam={onDragParamWire}
      />

      {/* 处理节点展开态：左侧竖向工具细栏 + 右侧动态编辑栏 + 底部居中外置浮栏（运行按钮 / 涂鸦选项互斥呈现） */}
      {isProcess && isExpanded && activeSubTool && (
        <>
          <ProcessToolRail
            toolId={node.toolId || toolId}
            activeSubId={activeSubTool.id}
            onSelectSubTool={(sub) => {
              useWorkflowStore.getState().selectProcessSubTool(node.id, sub)
              onProcessSubToolChanged?.()
            }}
          />
          <ProcessInspectorPanel
            node={node}
            upstream={inSources}
            subTool={activeSubTool}
            backendModelIds={backendModelIds}
            srcNaturalSize={srcNaturalSize}
            relightLights={effectiveRelightLights}
            activeRelightId={effectiveActiveRelightId}
            onSelectRelight={setActiveRelightId}
            onReplaceRelightLights={handleReplaceRelightLights}
            onLiveUpdateRelight={handleLiveUpdateRelight}
            onCommitRelight={handleCommitRelight}
            onAnimateRelightTo={handleAnimateRelightTo}
            drawTool={drawTool}
            onToggleDrawTool={(t) => setDrawTool((prev) => (prev === t ? null : t))}
            onHoverAnnotation={setHoveredAnnotN}
            onPromptChange={handleEditPromptChange}
            onUpdateParams={onUpdateParams}
            onUpdateExtra={updateExtraBatch}
            onPickRefMaterial={onPickRefMaterial}
            onBindInput={bindInput}
            onUnbindInput={unbindInput}
            onOpenSpatialPaint={onOpenSpatialPaint}
            onClose={() => useWorkflowStore.getState().toggleExpandedWfNode(node.id)}
          />
          <ProcessBottomDock
            node={node}
            subTool={activeSubTool}
            drawTool={drawTool}
            brushSize={brushSize}
            annotationCount={editAnnotations.length}
            areaAnnotationCount={areaAnnotationCount}
            invertMask={editInvertMask}
            outpaintInfo={
              outpaintResolved
                ? {
                    isDefault: outpaintResolved.isDefault,
                    hasExpansion: outpaintResolved.analysis.hasExpansion,
                    expandAreaPct: outpaintResolved.analysis.expandAreaPct,
                    scaleFactor: outpaintResolved.analysis.scaleFactor,
                  }
                : null
            }
            cropInfo={
              cropResolved
                ? {
                    isDefault: cropResolved.isDefault,
                    outPx: cropResolved.outPx,
                  }
                : null
            }
            onSetDrawTool={setDrawTool}
            onSetBrushSize={setBrushSize}
            onToggleInvertMask={handleToggleInvertMask}
            onUndoAnnotation={handleUndoAnnotation}
            onClearAnnotations={handleClearAnnotations}
            onResetOutpaint={handleResetOutpaint}
            onResetCrop={handleResetCrop}
            onRun={onRun}
          />
        </>
      )}

      {/* 普通节点参数面板：收起态不显示，仅通过点击节点名称 / 双击节点 / 右键菜单展开 */}
      {!isProcess && isExpanded && (
        <div className="krea-params" onClick={(e) => e.stopPropagation()}>
          {/* 提示词输入区：底部一行收模型选择与工具专属参数 */}
          {showPromptBox ? (
            <div className="krea-prompt-box">
              {node.spatial && (
                <div className="krea-prompt-head">
                  <button
                    type="button"
                    className="krea-inline-btn"
                    onClick={onOpenSpatialPaint}
                  >
                    <Brush size={11} />
                    <span>空间涂抹</span>
                  </button>
                </div>
              )}
              <ToolNodeComposer
                value={params.prompt || ''}
                placeholder="输入你的提示词"
                refs={params.refs || []}
                skills={params.skills || []}
                upstreams={inSources}
                allowedModalities={getAllowedRefModalities(node)}
                onChange={(next) => onUpdateParams({ prompt: next })}
                onSkillsChange={(next) => onUpdateParams({ skills: next })}
                onPickMaterial={onPickRefMaterial}
              />
              <div className="krea-prompt-foot">
                {!isLocalUtility && models.length > 0 && (
                  <ModelPickerPopover
                    value={params.model}
                    models={models}
                    onSelect={(m) =>
                      onUpdateParams({
                        model: m.id,
                        cost: m.cost,
                        ...alignMediaParamsForModel(m.id, params),
                      })
                    }
                  />
                )}
                {renderToolSpecificParams()}
              </div>
            </div>
          ) : (
            <div className="krea-prompt-foot is-solo">
              {!isLocalUtility && models.length > 0 && (
                <ModelPickerPopover
                  value={params.model}
                  models={models}
                  onSelect={(m) =>
                    onUpdateParams({
                      model: m.id,
                      cost: m.cost,
                      ...alignMediaParamsForModel(m.id, params),
                    })
                  }
                />
              )}
              {renderToolSpecificParams()}
            </div>
          )}
        </div>
      )}
    </>
  )
}
