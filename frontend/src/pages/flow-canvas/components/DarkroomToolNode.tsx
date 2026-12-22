import { useEffect, useMemo, useRef } from 'react'
import {
  BookmarkPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Film,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Music,
  Play,
  RotateCcw,
  Sliders,
  X,
} from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import {
  IMAGE_PROCESS_SUBTOOLS,
  VIDEO_PROCESS_SUBTOOLS,
  findToolById,
  isProcessTool,
  resolveProcessSubTool,
} from '../../workspace/atomicTools'
import { findModelCatalogItem, getModelsForTool } from '../../workspace/modelCatalog'
import { getToolInputParams, resolveInputBindings } from '../../workspace/toolInputs'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import type { FlowCanvasNode } from '../types'
import { getVaultPointerId, isNodeStale } from '../utils/nodeDerivation'
import VideoInlineScrubber from './VideoInlineScrubber'

interface Props {
  node: FlowCanvasNode
  onStartDragNode: (nodeId: string, e: React.MouseEvent) => void
  onStartWireFromNode: (nodeId: string, e: React.MouseEvent) => void
  onFinishWireToNode: (toNodeId: string, slotKey?: string) => void
  onContextMenu: (nodeId: string, e: React.MouseEvent) => void
}

const IMAGE_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']
const IMAGE_RES = ['1K', '2K', '4K']
const VIDEO_RES = ['720P', '768P', '1080P']
const VIDEO_DURS = [4, 5, 6, 8, 10]

export default function DarkroomToolNode({
  node,
  onStartDragNode,
  onStartWireFromNode,
  onFinishWireToNode,
  onContextMenu,
}: Props) {
  const {
    nodes,
    edges,
    selectedIds,
    expandedIds,
    inputPanelOpen,
    setSelectedIds,
    toggleSelectId,
    toggleExpandedId,
    setInputPanelOpen,
    updateNodeParams,
    selectProcessSubTool,
    unbindSlotSource,
    runNode,
    cancelNodeRun,
    archiveNodeToVault,
    selectNodeTake,
    expandTakesToDraftGroup,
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
    readyRunIds,
    searchHighlightIds,
    recordPointerHover,
    setFocusNodeId,
  } = useCanvasFlowStore()
  const { openHeroPreview, locateInVault } = useCanvasUiStore()

  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    if (!syncPlaySeq || !syncPlayGroupId || node.kind !== 'VIDEO') return
    const grp = groups.find((g) => g.id === syncPlayGroupId)
    if (grp && (grp.nodeIds.includes(node.id) || grp.agentMeta?.pairedNodeIds?.includes(node.id))) {
      const v = videoRef.current
      if (v) {
        v.currentTime = 0
        void v.play().catch(() => {})
      }
    }
  }, [syncPlaySeq, syncPlayGroupId, groups, node.id, node.kind])

  const selected = selectedIds.includes(node.id)
  const expanded = expandedIds.includes(node.id)
  const inputsOpen = Boolean(inputPanelOpen[node.id])
  const isDanger = dangerPreviewIds.includes(node.id)
  const isReadyRun = readyRunIds.includes(node.id)
  const isSearchHit = searchHighlightIds.includes(node.id)
  const isRunning = node.status === 'running'
  const isStale = useMemo(() => isNodeStale(node, nodes, edges), [node, nodes, edges])
  const vaultId = getVaultPointerId(node)
  const takes = node.takes || []
  const activeTakeIdx = Math.max(
    0,
    takes.findIndex((t) => t.id === node.activeTakeId),
  )
  const isFramedPulse = framedPulse?.kind === 'node' && framedPulse.ids.includes(node.id)
  const handleNum = stickyHandleByNodeId[node.id]
  const candidateNum = candidateBadges[node.id]

  const toolDef = node.toolId ? findToolById(node.toolId) : undefined
  const isProc = isProcessTool(node.toolId)
  const activeSub = isProc ? resolveProcessSubTool(node.toolId, node.params?.extra?.subTool) : null
  const subList =
    node.toolId === 'image.process'
      ? IMAGE_PROCESS_SUBTOOLS
      : node.toolId === 'video.process'
        ? VIDEO_PROCESS_SUBTOOLS
        : []

  const upstreamNodes = useMemo(() => {
    const ids = edges.filter((e) => e.to === node.id).map((e) => e.from)
    return ids
      .map((id) => nodes.find((n) => n.id === id))
      .filter((n): n is FlowCanvasNode => Boolean(n))
  }, [edges, nodes, node.id])

  const bindings = useMemo(() => resolveInputBindings(node, upstreamNodes), [node, upstreamNodes])
  const totalBoundCount = bindings.reduce((acc, b) => acc + b.nodes.length, 0)
  const inputParams = useMemo(() => getToolInputParams(node), [node])

  const availableModels = useMemo(() => {
    const toolKey = node.toolId || 'image.generate'
    const raw = getModelsForTool(toolKey)
    const ready = raw.filter((m) => m.backendReady === true)
    return ready.length ? ready : raw.slice(0, 6)
  }, [node.toolId])

  const modelItem = findModelCatalogItem(node.params?.model)
  const isBackendRunnable =
    Boolean(toolDef?.backendReady) &&
    (node.toolId === 'image.generate' || node.toolId === 'video.generate') &&
    (!modelItem || modelItem.backendReady === true)

  const mediaUrl = node.outputUrl ? resolveMediaUrl(node.outputUrl) : ''
  const ratioClass =
    node.params?.ratio === '1:1'
      ? 'is-square'
      : node.params?.ratio === '9:16'
        ? 'is-portrait'
        : ''
  const width = node.w || 412

  /** 双击工具节点（标题或画面）：展开提示词区、收起接入参数栏，并以光学直线运镜平滑居中适配；
   * - 点标题栏：已在聚焦态时再次双击可平滑回退原视野 / 全画布
   * - 点画幅区：已有成片且已在聚焦态时再次双击升级进入全屏 Hero 预览
   */
  const expandAndFocus = (source: 'head' | 'viewport') => {
    const st = useCanvasGraphStore.getState()
    const wasExpanded = st.expandedIds.includes(node.id)
    const hadInputOpen = Boolean(st.inputPanelOpen[node.id])
    if (hadInputOpen) st.setInputPanelOpen(node.id, false)
    if (!wasExpanded) st.toggleExpandedId(node.id)
    st.setSelectedIds([node.id])
    setFocusNodeId(node.id)
    const fire = () =>
      st.requestCamera({
        kind: 'focus',
        nodeIds: [node.id],
        toggleReturn: source === 'head' || !mediaUrl,
        onAlreadyFocused:
          source === 'viewport' && wasExpanded && mediaUrl
            ? () => openHeroPreview(node.id)
            : undefined,
      })
    if (hadInputOpen || !wasExpanded) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(fire))
    } else {
      fire()
    }
  }

  return (
    <div
      id={`fcnode_${node.id}`}
      className={`fc-node is-tool ${node.draft ? 'is-draft' : ''} ${selected ? 'is-selected' : ''} ${expanded ? 'is-expanded' : ''} ${
        isRunning ? 'is-running' : ''
      } ${isDanger ? 'is-danger' : ''} ${isReadyRun ? 'is-ready-run' : ''} ${
        isSearchHit ? 'is-search-hit' : ''
      } ${isFramedPulse ? 'is-framed-pulse' : ''}`}
      style={{
        width,
        transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
      }}
      onMouseEnter={() => recordPointerHover(node.id)}
      onMouseDown={(e) => {
        if (
          (e.target as HTMLElement).closest(
            'button, input, textarea, select, .fc-port-out, .fc-port-in, .fc-video-tl',
          )
        ) {
          return
        }
        e.stopPropagation()
        setFocusNodeId(node.id)
        if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
        else if (!selected) setSelectedIds([node.id])
        onStartDragNode(node.id, e)
      }}
      onMouseUp={() => {
        onFinishWireToNode(node.id)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!selected) setSelectedIds([node.id])
        onContextMenu(node.id, e)
      }}
    >
      {showIndexBadges && handleNum != null && (
        <span className="fc-handle-badge">#{handleNum}</span>
      )}
      {candidateNum != null && <span className="fc-candidate-badge">{candidateNum}</span>}

      {/* 外部上侧标题栏 */}
      <div
        className="fc-node-head"
        onMouseDown={(e) => {
          e.stopPropagation()
          setFocusNodeId(node.id)
          if (!selected) setSelectedIds([node.id])
          onStartDragNode(node.id, e)
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          expandAndFocus('head')
        }}
      >
        <div className="fc-node-title-wrap">
          {node.kind === 'VIDEO' ? (
            <Film size={13} color="#ffffff" />
          ) : node.kind === 'AUDIO' ? (
            <Music size={13} color="#ffffff" />
          ) : (
            <ImageIcon size={13} color="#ffffff" />
          )}
          <span className="fc-node-name">{node.title}</span>
          {node.draft && <span className="fc-draft-tag">草稿</span>}
          {isStale && (
            <span className="fc-stale-pill" title="上游连线内容已变更，当前画面可能已过时，可重新生成">
              <i />
              上游已更新
            </span>
          )}
        </div>
        <span className="fc-node-meta tabular">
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
          {modelItem?.name || node.params?.model || ''}
          {node.params?.cost ? ` · ${node.params.cost} 算力` : ''}
        </span>
      </div>

      {/* 输出端口 */}
      <span
        className="fc-port-out"
        title="拖拽连线到下游节点"
        onMouseDown={(e) => {
          e.stopPropagation()
          onStartWireFromNode(node.id, e)
        }}
      />

      {/* 1. 无框画幅视口 */}
      <div
        className={`fc-viewport ${ratioClass}`}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button, input, textarea, select, .fc-video-tl')) return
          e.stopPropagation()
          expandAndFocus('viewport')
        }}
      >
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
        ) : mediaUrl ? (
          <img className="fc-media" src={mediaUrl} alt={node.title} draggable={false} />
        ) : (
          <div className="fc-placeholder">
            {node.kind === 'VIDEO' ? <Film size={24} /> : node.kind === 'AUDIO' ? <Music size={24} /> : <ImageIcon size={24} />}
            <span>{isBackendRunnable ? '双击展开参数或语音口述提示词' : '参数编排节点（Phase 3 接通后端）'}</span>
          </div>
        )}

        {/* 暗房光学曝光渲染层 */}
        {isRunning && (
          <div className="fc-running-overlay">
            <div className="fc-running-head">
              <span>暗房曝光</span>
              <span className="fc-running-pct tabular">{Math.round(node.progress || 12)}%</span>
            </div>
            <div className="fc-prog-bar">
              <div className="fc-prog-fill" style={{ width: `${Math.round(node.progress || 12)}%` }} />
            </div>
            <button
              type="button"
              className="fc-running-cancel"
              onClick={(e) => {
                e.stopPropagation()
                void cancelNodeRun(node.id)
              }}
            >
              取消任务
            </button>
          </div>
        )}

        {/* 错误重试层 */}
        {node.status === 'error' && !isRunning && (
          <div className="fc-error-overlay">
            <div>{node.errorMsg || '生成失败'}</div>
            <button
              type="button"
              className="fc-mini-pill is-on"
              onClick={(e) => {
                e.stopPropagation()
                void runNode(node.id)
              }}
            >
              <RotateCcw size={11} />
              <span>重试</span>
            </button>
          </div>
        )}

        {/* 单节点内嵌 Take Stack 历史版本切换条（仅 >= 2 条时出现，平时完全隐形） */}
        {takes.length >= 2 && !isRunning && (
          <div
            className="fc-take-pill"
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="fc-take-btn"
              title="上一条历史版本"
              disabled={activeTakeIdx <= 0}
              onClick={(e) => {
                e.stopPropagation()
                const prev = takes[activeTakeIdx - 1]
                if (prev) selectNodeTake(node.id, prev.id)
              }}
            >
              <ChevronLeft size={12} />
            </button>
            <span className="fc-take-count tabular">
              {activeTakeIdx + 1}/{takes.length}
            </span>
            <button
              type="button"
              className="fc-take-btn"
              title="下一条历史版本"
              disabled={activeTakeIdx >= takes.length - 1}
              onClick={(e) => {
                e.stopPropagation()
                const next = takes[activeTakeIdx + 1]
                if (next) selectNodeTake(node.id, next.id)
              }}
            >
              <ChevronRight size={12} />
            </button>
            <span className="fc-take-sep" />
            <button
              type="button"
              className="fc-take-expand"
              title="将所有历史版本展开为草稿分组并排对比"
              onClick={(e) => {
                e.stopPropagation()
                expandTakesToDraftGroup(node.id)
              }}
            >
              <Layers size={11} />
              <span>展开</span>
            </button>
          </div>
        )}

        {/* 右上极简快捷操作 */}
        <div className="fc-node-quick-bar">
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
          {mediaUrl && (
            <button
              type="button"
              className="fc-node-quick-btn"
              title="存入项目正式素材库（附配方快照）"
              onClick={(e) => {
                e.stopPropagation()
                void archiveNodeToVault(node.id, 'new')
              }}
            >
              <BookmarkPlus size={13} />
            </button>
          )}
          <button
            type="button"
            className="fc-node-quick-btn"
            title={expanded ? '收起参数面板' : '展开参数面板'}
            onClick={(e) => {
              e.stopPropagation()
              toggleExpandedId(node.id)
            }}
          >
            <Sliders size={13} />
          </button>
        </div>
      </div>

      {/* 篇章 3：若已产出视频，内嵌时间轴打点条 */}
      {mediaUrl && node.kind === 'VIDEO' && (
        <VideoInlineScrubber
          nodeId={node.id}
          videoRef={videoRef}
          markInSec={node.markInSec}
          markOutSec={node.markOutSec}
        />
      )}

      {/* 2. 可折叠「接入参数」槽位栏 */}
      <div className="fc-inputs">
        <button
          type="button"
          className="fc-inputs-head"
          onClick={(e) => {
            e.stopPropagation()
            setInputPanelOpen(node.id, !inputsOpen)
          }}
        >
          {!inputsOpen && (
            <span
              className={`fc-port-in ${totalBoundCount > 0 ? 'is-bound' : ''}`}
              onMouseUp={(e) => {
                e.stopPropagation()
                onFinishWireToNode(node.id)
              }}
            />
          )}
          <strong>接入参数</strong>
          <span className="fc-inputs-summary">
            {totalBoundCount > 0 ? `已接入 ${totalBoundCount} 项` : `${inputParams.length} 个槽位`}
          </span>
          {inputsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>

        {inputsOpen && (
          <div>
            {bindings.map((b) => (
              <div
                key={b.param.key}
                className="fc-input-row"
                onMouseUp={(e) => {
                  e.stopPropagation()
                  onFinishWireToNode(node.id, b.param.key)
                }}
              >
                <span
                  className={`fc-port-in ${b.nodes.length > 0 ? 'is-bound' : ''}`}
                  title={`接入 ${b.param.label}`}
                />
                <span className="fc-input-name">{b.param.label}</span>
                <div className="fc-input-slots">
                  {b.nodes.length === 0 ? (
                    <span style={{ color: 'var(--fc-ink-3)', fontSize: 12 }}>未接入</span>
                  ) : (
                    b.nodes.map((u) => (
                      <div key={u.id} className="fc-input-thumb" title={u.title}>
                        {u.outputUrl && u.kind === 'VIDEO' ? (
                          <video src={resolveMediaUrl(u.outputUrl)} muted playsInline />
                        ) : u.outputUrl ? (
                          <img src={resolveMediaUrl(u.outputUrl)} alt={u.title} />
                        ) : (
                          <span style={{ fontSize: 10, padding: 2 }}>{u.title.slice(0, 2)}</span>
                        )}
                        <button
                          type="button"
                          className="fc-input-thumb-rm"
                          title="解除接入"
                          onClick={(e) => {
                            e.stopPropagation()
                            unbindSlotSource(node.id, b.param.key, u.id)
                          }}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. 可折叠「提示词与参数」暗房抽屉 */}
      {expanded && node.params && (
        <div
          className="fc-params-drawer"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {/* 处理节点二级工具切换条 */}
          {isProc && subList.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {subList.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  className={`fc-mini-pill ${activeSub?.id === sub.id ? 'is-on' : ''}`}
                  onClick={() => selectProcessSubTool(node.id, sub)}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          {/* 已连入上游 @chip 快捷标签 */}
          {upstreamNodes.length > 0 && (
            <div className="fc-ref-chips">
              {upstreamNodes.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  className="fc-ref-chip"
                  title="点击插入 @引用到提示词"
                  onClick={() => {
                    const cur = node.params?.prompt || ''
                    const token = `@${u.title}`
                    if (!cur.includes(token)) {
                      updateNodeParams(node.id, { prompt: cur ? `${cur} ${token}` : `${token} ` })
                    }
                  }}
                >
                  {u.outputUrl && u.kind === 'IMAGE' && (
                    <img src={resolveMediaUrl(u.outputUrl)} alt={u.title} />
                  )}
                  <span>@{u.title}</span>
                </button>
              ))}
            </div>
          )}

          <textarea
            className="fc-prompt-area"
            placeholder="输入或语音口述画面提示词…"
            value={node.params.prompt || ''}
            onChange={(e) =>
              updateNodeParams(node.id, { prompt: e.target.value }, { skipUndo: true })
            }
          />

          <div className="fc-params-foot">
            <div className="fc-params-controls">
              <select
                className="fc-select-pill"
                aria-label="选择模型"
                value={node.params.model}
                onChange={(e) => updateNodeParams(node.id, { model: e.target.value })}
              >
                {availableModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
                {!availableModels.some((m) => m.id === node.params?.model) && (
                  <option value={node.params.model}>{node.params.model}</option>
                )}
              </select>

              <select
                className="fc-select-pill"
                aria-label="画幅比例"
                value={node.params.ratio}
                onChange={(e) => updateNodeParams(node.id, { ratio: e.target.value })}
              >
                {IMAGE_RATIOS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>

              <select
                className="fc-select-pill"
                aria-label="清晰度"
                value={node.params.resolution}
                onChange={(e) => updateNodeParams(node.id, { resolution: e.target.value })}
              >
                {(node.kind === 'VIDEO' ? VIDEO_RES : IMAGE_RES).map((res) => (
                  <option key={res} value={res}>
                    {res}
                  </option>
                ))}
              </select>

              {node.kind === 'VIDEO' && (
                <select
                  className="fc-select-pill"
                  aria-label="视频时长"
                  value={node.params.durationSec || 5}
                  onChange={(e) =>
                    updateNodeParams(node.id, { durationSec: Number(e.target.value) })
                  }
                >
                  {VIDEO_DURS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}s
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              className="fc-run-pill tabular"
              disabled={isRunning || !isBackendRunnable}
              title={isBackendRunnable ? '运行此节点生成' : 'Phase 3 接入后端执行'}
              onClick={() => void runNode(node.id)}
            >
              <Play size={11} />
              <span>{isBackendRunnable ? '生成' : '即将接入'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
