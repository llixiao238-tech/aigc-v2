import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Box, Columns2, Download, Eye, Pencil, Save } from 'lucide-react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import {
  MODALITY_COLOR,
  MODALITY_LABEL,
  findToolById,
  getToolMenuGroups,
} from './atomicTools'
import {
  getNodeModality,
  getPrimaryTake,
  getSingleRecipeSnapshot,
  isAgentsSpecNode,
  isContainerType,
  type WorkspaceNode,
} from './types'
import { useWorkspaceStore } from './workspaceStore'
import { useWorkflowStore } from './workflowStore'
import { KindBadge, ModalityIcon } from './MaterialPanel'

function ratioOfMaterial(node: WorkspaceNode): number {
  const take = getPrimaryTake(node)
  const snap = getSingleRecipeSnapshot(node)
  const raw = take?.aspectRatio || snap?.ratio || ''
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)\s*$/.exec(raw)
  if (m) return Number(m[1]) / Number(m[2])
  const kind = getNodeModality(node)
  if (kind === 'DOCUMENT') return 3 / 4
  if (kind === 'VIDEO' || kind === 'EDIT' || kind === 'AUDIO') return 16 / 9
  return 4 / 3
}

function fitRect(ratio: number, cw: number, ch: number) {
  const w = Math.min(cw, ch * ratio)
  return { w, h: w / ratio }
}

const GAP = 12
const SPLIT_MIN = 0.16
const SPLIT_MAX = 0.84

/**
 * 素材智能对照预览弹窗：
 * - 左侧工具栏：创作助手引用卡 + 5 类可折叠原子工具箱 + 3 态自适应画布入口 + 下载
 * - 右侧舞台：图像/视频/音频/3D预览 + 文档直接就地编辑保存 + 悬停左上角毛玻璃信息卡
 * - 底部浮层：同容器其他素材 | 最近预览跨容器素材 + 智能自适应双图对照模式（可拖拽分隔线，双击复原 50/50）
 */
export default function MaterialPreviewModal() {
  const navigate = useNavigate()
  const { projectId, nodes, updateNode, addNodesToChat, toggleTimeline } = useWorkspaceStore()
  const {
    previewModalNodeId,
    previewModalTakeId,
    previewRecentIds,
    wfNodes,
    openPreviewModal,
    openMaterialOnCanvas,
    addSourceNodeFromMaterial,
    appendToolNode,
    setTopMode,
    showToast,
  } = useWorkflowStore()

  const mainNode = useMemo(
    () => (previewModalNodeId != null ? nodes.find((n) => n.id === previewModalNodeId) ?? null : null),
    [nodes, previewModalNodeId],
  )

  const [compareOn, setCompareOn] = useState(false)
  const [compareId, setCompareId] = useState<number | null>(null)
  const [split, setSplit] = useState(0.5)
  const [draggingSplit, setDraggingSplit] = useState(false)
  const [docDraft, setDocDraft] = useState('')
  const [docDirty, setDocDirty] = useState(false)
  const [docEditMode, setDocEditMode] = useState(true)
  const [savingDoc, setSavingDoc] = useState(false)
  const [stageWidth, setStageWidth] = useState(890)
  const stageRef = useRef<HTMLDivElement>(null)

  const compareNode = useMemo(
    () => (compareOn && compareId != null ? nodes.find((n) => n.id === compareId) ?? null : null),
    [nodes, compareOn, compareId],
  )

  useEffect(() => {
    if (!mainNode) return
    const md = typeof mainNode.content?.markdown === 'string' ? mainNode.content.markdown : mainNode.description || ''
    setDocDraft(md)
    setDocDirty(false)
    // 含内嵌图片或视觉参考设定文档默认展示富文本渲染视图，方便直接看参考图
    const hasEmbeddedImg = md.includes('![') || mainNode.content?.docKind === 'VISUAL_REF'
    setDocEditMode(!hasEmbeddedImg)
  }, [mainNode?.id])

  useEffect(() => {
    if (!previewModalNodeId) {
      setCompareOn(false)
      setCompareId(null)
      setSplit(0.5)
    }
  }, [previewModalNodeId])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width
      if (w && w > 0) setStageWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [previewModalNodeId])

  useEffect(() => {
    if (!mainNode) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openPreviewModal(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mainNode, openPreviewModal])

  if (!mainNode) return null

  const mainKind = getNodeModality(mainNode)
  const toolGroups = getToolMenuGroups(mainKind)

  const liveCanvasNode = wfNodes.find((n) => n.materialNodeId === mainNode.id)
  const mainSnap = getSingleRecipeSnapshot(mainNode)
  const canvasBtnLabel = liveCanvasNode
    ? '定位画布 ↗'
    : mainSnap
      ? '在画布还原创建快照 ↺'
      : '在画布新建'

  // 底部浮层：左 = 同容器其他素材；右 = 最近预览过的跨容器素材
  const sameContainerSiblings = nodes
    .filter((n) => !isContainerType(n.nodeType) && n.id !== mainNode.id && n.parentId === mainNode.parentId)
    .slice(0, 8)
  const siblingIdSet = new Set(sameContainerSiblings.map((n) => n.id))
  const recentCrossItems = previewRecentIds
    .map((id) => nodes.find((n) => n.id === id))
    .filter((n): n is WorkspaceNode => Boolean(n && !isContainerType(n.nodeType) && n.id !== mainNode.id && !siblingIdSet.has(n.id)))
    .slice(0, 3)

  // 智能对照布局计算
  const hasCompare = Boolean(compareOn && compareNode)
  const capH = Math.max(400, Math.round(window.innerHeight * 0.84 - 36))
  const baseH = Math.min(620, capH)
  const W = Math.max(360, stageWidth)

  let dir: 'single' | 'row' | 'col' = 'single'
  let stageH = baseH
  let rectA = { x: 0, y: 0, w: W, h: baseH }
  let rectB = { x: 0, y: 0, w: W, h: baseH }

  if (hasCompare && compareNode) {
    const ratios = [ratioOfMaterial(mainNode), ratioOfMaterial(compareNode)]
    const evalArea = (d: 'row' | 'col') => {
      const cells =
        d === 'row'
          ? [{ w: W * 0.5 - GAP / 2, h: baseH }, { w: W * 0.5 - GAP / 2, h: baseH }]
          : [{ w: W, h: baseH * 0.5 - GAP / 2 }, { w: W, h: baseH * 0.5 - GAP / 2 }]
      return ratios.reduce((s, r, i) => {
        const f = fitRect(r, cells[i].w, cells[i].h)
        return s + f.w * f.h
      }, 0)
    }
    dir = evalArea('row') >= evalArea('col') ? 'row' : 'col'
    const cellsBase =
      dir === 'row'
        ? [{ x: 0, y: 0, w: W * split - GAP / 2, h: baseH }, { x: W * split + GAP / 2, y: 0, w: W * (1 - split) - GAP / 2, h: baseH }]
        : [{ x: 0, y: 0, w: W, h: baseH * split - GAP / 2 }, { x: 0, y: baseH * split + GAP / 2, w: W, h: baseH * (1 - split) - GAP / 2 }]
    const need =
      dir === 'row'
        ? Math.max(...ratios.map((ra, i) => cellsBase[i].w / ra))
        : 2 * (W / Math.min(...ratios)) + GAP
    stageH = Math.round(Math.min(Math.min(740, capH), Math.max(Math.min(460, capH), need)))
    const cells =
      dir === 'row'
        ? [{ x: 0, y: 0, w: W * split - GAP / 2, h: stageH }, { x: W * split + GAP / 2, y: 0, w: W * (1 - split) - GAP / 2, h: stageH }]
        : [{ x: 0, y: 0, w: W, h: stageH * split - GAP / 2 }, { x: 0, y: stageH * split + GAP / 2, w: W, h: stageH * (1 - split) - GAP / 2 }]
    const fA = fitRect(ratios[0], cells[0].w, cells[0].h)
    const fB = fitRect(ratios[1], cells[1].w, cells[1].h)
    rectA = { x: cells[0].x + (cells[0].w - fA.w) / 2, y: cells[0].y + (cells[0].h - fA.h) / 2, w: fA.w, h: fA.h }
    rectB = { x: cells[1].x + (cells[1].w - fB.w) / 2, y: cells[1].y + (cells[1].h - fB.h) / 2, w: fB.w, h: fB.h }
  }

  const handleSaveDoc = async () => {
    if (!mainNode || mainNode.nodeType !== 'DOCUMENT') return
    setSavingDoc(true)
    try {
      await updateNode(mainNode.id, {
        content: {
          ...(mainNode.content || {}),
          markdown: docDraft,
        },
      })
      setDocDirty(false)
      showToast(`已保存「${mainNode.title}」`)
    } finally {
      setSavingDoc(false)
    }
  }

  const handleInvokeTool = (toolId: string) => {
    const tool = findToolById(toolId)
    if (!tool) return
    if (tool.id === 'edit.timeline') {
      openPreviewModal(null)
      toggleTimeline(true)
      return
    }
    let srcWfId = wfNodes.find((n) => n.materialNodeId === mainNode.id)?.id || null
    if (!srcWfId) {
      srcWfId = addSourceNodeFromMaterial(mainNode, { x: 180, y: 240 })
    }
    const newToolId = appendToolNode(srcWfId, tool, undefined, mainKind)
    openPreviewModal(null)
    setTopMode('canvas', { focusWfNodeId: newToolId })
    showToast(
      tool.backendReady
        ? `已在画布挂载「${tool.label}」并展开调参`
        : `已挂载「${tool.label}」（待接入后端，可先编排参数）`,
    )
  }

  const handleDownload = () => {
    if (mainNode.nodeType === 'DOCUMENT') {
      const blob = new Blob([docDraft], { type: 'text/markdown;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = mainNode.title.endsWith('.md') ? mainNode.title : `${mainNode.title}.md`
      a.click()
      URL.revokeObjectURL(url)
      return
    }
    const take = getPrimaryTake(mainNode)
    if (take?.url) {
      const a = document.createElement('a')
      a.href = take.url
      a.download = mainNode.title
      a.target = '_blank'
      a.click()
    } else {
      showToast('当前素材暂无可下载文件')
    }
  }

  const renderPaneContent = (node: WorkspaceNode, editableDoc: boolean) => {
    const kind = getNodeModality(node)
    const requestedTake = node.id === previewModalNodeId && previewModalTakeId
      ? node.takes.find((t) => t.id === previewModalTakeId)
      : undefined
    const take = requestedTake ?? getPrimaryTake(node)
    const snap = getSingleRecipeSnapshot(node)

    return (
      <>
        {/* 悬停浮现的基础信息与单节点生成快照 */}
        <div className="rvm-meta">
          <div className="rvm-meta-title">
            <KindBadge kind={kind} />
            <span>{node.title}</span>
          </div>
          <div className="rvm-meta-row"><span className="k">类型</span><span className="v">{MODALITY_LABEL[kind]}</span></div>
          {(snap?.model || take?.model) && (
            <div className="rvm-meta-row"><span className="k">模型</span><span className="v">{snap?.model || take?.model}</span></div>
          )}
          {(snap?.ratio || take?.aspectRatio || snap?.resolution || take?.resolution) && (
            <div className="rvm-meta-row">
              <span className="k">规格</span>
              <span className="v">{[snap?.ratio || take?.aspectRatio, snap?.resolution || take?.resolution].filter(Boolean).join(' · ')}</span>
            </div>
          )}
          {snap?.seed && <div className="rvm-meta-row"><span className="k">Seed</span><span className="v tabular">{snap.seed}</span></div>}
          {snap?.prompt && (
            <div className="rvm-meta-row">
              <span className="k">提示词</span>
              <span className="v" style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{snap.prompt}</span>
            </div>
          )}
        </div>

        {/* 主体渲染：文档就地编辑 / 图片 / 视频 / 音频 / 3D */}
        {node.nodeType === 'DOCUMENT' ? (
          editableDoc ? (
            <div className="rvm-doc-editor">
              <div className="rvm-doc-toolbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <KindBadge kind="DOCUMENT" />
                  <strong style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.title}</strong>
                  {isAgentsSpecNode(node) && (
                    <span className="count-pill" style={{ background: 'var(--c-brown-soft)', color: 'var(--c-brown)' }}>
                      全局规范
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="mini-btn"
                    style={{ height: 28, padding: '0 10px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    onClick={() => setDocEditMode((v) => !v)}
                  >
                    {docEditMode ? <Eye size={12.5} /> : <Pencil size={12.5} />}
                    <span>{docEditMode ? '渲染预览' : '编辑源码'}</span>
                  </button>
                  <button
                    type="button"
                    className="dark-cta"
                    style={{ height: 28, padding: '0 12px', fontSize: 11.5 }}
                    disabled={!docDirty || savingDoc}
                    onClick={() => void handleSaveDoc()}
                  >
                    <Save size={12.5} />
                    <span>{savingDoc ? '保存中...' : docDirty ? '保存修改' : '已保存'}</span>
                  </button>
                </div>
              </div>
              {docEditMode ? (
                <textarea
                  className="rvm-doc-textarea"
                  value={docDraft}
                  placeholder="在此直接编辑 Markdown 文档内容..."
                  onChange={(e) => {
                    setDocDraft(e.target.value)
                    setDocDirty(true)
                  }}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                      e.preventDefault()
                      void handleSaveDoc()
                    }
                  }}
                />
              ) : (
                <div
                  className="fws-md-prose"
                  style={{ height: '100%', overflowY: 'auto', border: 'none', borderRadius: 0 }}
                  dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(
                      marked.parse(docDraft || '*（文档暂无内容）*', { async: false, breaks: true }) as string,
                    ),
                  }}
                />
              )}
            </div>
          ) : (
            <div
              className="fws-md-prose"
              style={{ height: '100%', overflowY: 'auto', padding: '18px 18px 66px', border: 'none', borderRadius: 0 }}
              dangerouslySetInnerHTML={{
                __html: DOMPurify.sanitize(
                  marked.parse(
                    typeof node.content?.markdown === 'string'
                      ? node.content.markdown
                      : node.description || '（空文档）',
                    { async: false, breaks: true },
                  ) as string,
                ),
              }}
            />
          )
        ) : node.nodeType === 'SCENE_3D' ? (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
            <div style={{ width: 58, height: 58, borderRadius: 16, background: 'var(--c-violet-soft)', color: 'var(--c-violet)', display: 'grid', placeItems: 'center' }}>
              <Box size={28} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{node.title}</div>
              {node.content?.hint && (
                <div style={{ fontSize: 12.5, color: 'var(--ink-2)', marginTop: 4 }}>{node.content.hint}</div>
              )}
            </div>
            {projectId && (
              <button
                type="button"
                className="dark-cta"
                onClick={() => {
                  openPreviewModal(null)
                  const epId = node.content?.directorEpisodeId || 1
                  navigate(`/workshop/${projectId}/episodes/${epId}/director`)
                }}
              >
                打开 3D 导演分镜台 ↗
              </button>
            )}
          </div>
        ) : kind === 'AUDIO' ? (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }}>
            <ModalityIcon kind="AUDIO" size={44} />
            <div style={{ fontSize: 14, fontWeight: 600 }}>{node.title}</div>
            {take?.url ? <audio controls src={take.url} style={{ width: '76%', maxWidth: 420 }} /> : <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>暂无音频文件</span>}
          </div>
        ) : kind === 'VIDEO' && take?.url ? (
          <video key={take.id} src={take.url} controls playsInline />
        ) : take?.url ? (
          <img key={take.id} src={take.url} alt={node.title} />
        ) : (
          <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
            暂无可预览画面
          </div>
        )}
      </>
    )
  }

  const onSplitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !stageRef.current) return
    e.preventDefault()
    e.stopPropagation()
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    setDraggingSplit(true)
    const onMove = (ev: PointerEvent) => {
      const rc = stageRef.current?.getBoundingClientRect()
      if (!rc) return
      const v = dir === 'row' ? (ev.clientX - rc.left) / rc.width : (ev.clientY - rc.top) / rc.height
      setSplit(Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, v)))
    }
    const onUp = () => {
      setDraggingSplit(false)
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onUp)
      handle.removeEventListener('pointercancel', onUp)
    }
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onUp)
    handle.addEventListener('pointercancel', onUp)
  }

  const renderThumb = (item: WorkspaceNode) => {
    const kind = getNodeModality(item)
    const take = getPrimaryTake(item)
    const hasImg = kind === 'IMAGE' && Boolean(take?.url)
    const hasVid = kind === 'VIDEO' && Boolean(take?.url)
    const isCmp = compareOn && compareId === item.id
    return (
      <button
        type="button"
        key={item.id}
        className={`rvm-thumb ${isCmp ? 'is-cmp' : ''}`}
        title={`${item.title}${isCmp ? '（对照中）' : ''}`}
        onClick={() => {
          if (!compareOn) {
            openPreviewModal(item.id)
          } else if (item.id === mainNode.id) {
            showToast('当前已在预览该素材，请点选另一项对照')
          } else {
            setCompareId(item.id)
            setSplit(0.5)
          }
        }}
      >
        {hasImg ? (
          <img src={take!.url} alt="" />
        ) : hasVid ? (
          <video src={take!.url} muted playsInline preload="metadata" />
        ) : (
          <ModalityIcon kind={kind} size={18} />
        )}
      </button>
    )
  }

  return (
    <div className="modal-backdrop" onClick={() => openPreviewModal(null)}>
      <div
        className="modal-card rvm-card"
        style={{ width: hasCompare ? Math.min(1320, window.innerWidth * 0.94) : Math.min(1160, window.innerWidth * 0.94) }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-body rvm-body">
          {/* 左侧工具栏 */}
          <div className="rvm-rail">
            <button
              type="button"
              className="rvm-agent-card"
              onClick={() => {
                addNodesToChat([mainNode.id])
                openPreviewModal(null)
                showToast(`已引用「${mainNode.title}」到对话`)
              }}
              title="引用到对话，让创作助手处理"
            >
              <svg width="30" height="30" viewBox="0 0 32 32" style={{ flexShrink: 0 }}>
                <circle cx="16" cy="16" r="14" fill="#4bb8a9" />
                <rect x="13" y="10" width="2.8" height="7" rx="1.4" fill="#fff" transform="rotate(-14 14 13)" />
                <rect x="19" y="9" width="2.8" height="7" rx="1.4" fill="#fff" transform="rotate(-14 20 12)" />
              </svg>
              <span className="rvm-agent-text">
                <span className="rvm-agent-name">引用到对话</span>
              </span>
            </button>

            <div className="rvm-tools">
              {toolGroups.map((g) => (
                <div key={g.modality} className="rvm-box-card is-open">
                  <div className="rvm-box-head" style={{ cursor: 'default' }}>
                    <span className="rvm-box-ico" style={{ background: g.soft }}>
                      <ModalityIcon kind={g.modality} size={15} />
                    </span>
                    <span className="rvm-box-name">{g.label}</span>
                    <span className="rvm-box-cnt">{g.totalCount}</span>
                  </div>
                  <div className="rvm-box-tools">
                    {g.sections.flatMap((sec) => sec.items).map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        className={`rvm-tool-item ${!t.backendReady ? 'is-planned' : ''}`}
                        onClick={() => handleInvokeTool(t.id)}
                        title={`默认模型：${t.defaultModel} · 输入：${t.slots.join(' + ')}${!t.backendReady ? '（待接入后端）' : ''}`}
                      >
                        <span className="sec-dot" style={{ background: MODALITY_COLOR[t.kind] }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.label}</span>
                        <span className={`rvm-tool-cost ${t.id === 'edit.timeline' ? 'is-local' : !t.backendReady ? 'is-planned' : t.tier === 'L0' ? 'is-local' : ''}`}>
                          {t.id === 'edit.timeline'
                            ? '剪辑台'
                            : t.sourceHint
                              ? t.sourceHint
                              : !t.backendReady
                                ? '待接入'
                                : t.tier === 'L0'
                                  ? '本地'
                                  : `⚡${t.cost}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="rvm-rail-foot">
              <button
                type="button"
                className="pill-btn is-soft"
                style={{ height: 32, justifyContent: 'center' }}
                onClick={() => {
                  openPreviewModal(null)
                  openMaterialOnCanvas(mainNode)
                }}
              >
                {canvasBtnLabel}
              </button>
              <button
                type="button"
                className="dark-cta"
                style={{ height: 32, fontSize: 12 }}
                onClick={handleDownload}
              >
                <Download size={13} />
                <span>下载</span>
              </button>
            </div>
          </div>

          {/* 右侧主舞台 */}
          <div className="rvm-main">
            <div
              ref={stageRef}
              className={`rvm-stage ${draggingSplit ? 'is-dragging' : ''}`}
              style={{ height: stageH }}
            >
              {/* 主预览窗格 */}
              <div
                className={`rvm-pane ${mainNode.nodeType === 'DOCUMENT' ? 'is-doc' : ''}`}
                style={{ left: rectA.x, top: rectA.y, width: rectA.w, height: rectA.h }}
              >
                {renderPaneContent(mainNode, true)}
              </div>

              {/* 对照副窗格 */}
              {hasCompare && compareNode && (
                <>
                  <div
                    className={`rvm-pane ${compareNode.nodeType === 'DOCUMENT' ? 'is-doc' : ''}`}
                    style={{ left: rectB.x, top: rectB.y, width: rectB.w, height: rectB.h }}
                  >
                    {renderPaneContent(compareNode, false)}
                  </div>
                  <div
                    className={`rvm-split ${dir === 'row' ? 'is-row' : 'is-col'} ${draggingSplit ? 'is-drag' : ''}`}
                    style={dir === 'row' ? { left: `${split * 100}%` } : { top: `${split * 100}%` }}
                    title="拖动调整两块预览比例，双击回到 50 / 50"
                    onPointerDown={onSplitPointerDown}
                    onDoubleClick={() => setSplit(0.5)}
                  />
                </>
              )}

              {compareOn && !compareNode && (
                <div className="rvm-hint">点击下方另一个素材开始对照</div>
              )}

              {/* 底部浮层：同容器 | 最近跨容器 + 对照开关 */}
              <div className="rvm-strip">
                <div className="rvm-strip-group">
                  {sameContainerSiblings.length ? (
                    sameContainerSiblings.map(renderThumb)
                  ) : (
                    <span className="rvm-strip-empty">无其他素材</span>
                  )}
                </div>
                <span className="rvm-strip-div" />
                <div className="rvm-strip-group">
                  {recentCrossItems.length ? (
                    recentCrossItems.map(renderThumb)
                  ) : (
                    <span className="rvm-strip-empty">无最近预览</span>
                  )}
                </div>
                <button
                  type="button"
                  className={`rvm-strip-cmp ${compareOn ? 'is-on' : ''}`}
                  onClick={() => {
                    const next = !compareOn
                    setCompareOn(next)
                    if (!next) setCompareId(null)
                    else setSplit(0.5)
                  }}
                >
                  <Columns2 size={14} />
                  <span>{compareOn ? '对照中' : '对照'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
