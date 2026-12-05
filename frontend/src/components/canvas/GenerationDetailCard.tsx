/* ============================ 生成详情卡（N49/N73） ============================ */
/* 右键「生成详情」弹出的详情面板：lastGen（提示词/参数）+ refNodeIds 参考链（可点跳转）
   + 生成时间与 outputId；手动导入节点只显示来源卡片（无提示词/参数/参考链）。
   不做悬停浮层。 */

import { X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { CanvasNodeData } from './canvasTypes'
import { CANVAS_THEME } from './canvasTheme'

type Props = {
  node: CanvasNodeData
  /** 参考节点解析（id → 节点，用于参考链显示标题与跳转） */
  nodeById: Map<string, CanvasNodeData>
  onJumpTo: (nodeId: string) => void
  onClose: () => void
}

/** 产出生成信息（GET /outputs/{id}/source） */
type OutputSource = {
  prompt?: string
  model?: string
  aspectRatio?: string
  resolution?: string
  duration?: number
  mode?: string
  seed?: number
  createdAt?: string
  status?: string
  source?: string
}

const FIELD_LABEL: Record<string, string> = {
  model: '模型',
  aspectRatio: '画幅',
  resolution: '清晰度',
  duration: '时长',
  count: '张数',
  mode: '生成方式',
  seed: '种子',
}

export default function GenerationDetailCard({ node, nodeById, onJumpTo, onClose }: Props) {
  const meta = node.metadata || {}
  const lastGen = meta.lastGen
  const imported = meta.importedFrom
  const refs = (meta.refNodeIds || []).map((id) => ({ id, node: nodeById.get(id) })).filter((r) => r.node)

  /* 无 lastGen 时回退到后端产出来源（分镜列表生成 / 直接挂载的产出也能看生成信息） */
  const outputId = Number(meta.outputId || 0)
  const { data: fetchedSource, isLoading: sourceLoading } = useQuery({
    queryKey: ['output-source', outputId],
    enabled: !lastGen && !!outputId,
    staleTime: 60_000,
    queryFn: () => api<OutputSource>('/api/workshop/outputs/' + outputId + '/source'),
  })
  const gen = (lastGen || fetchedSource) as (OutputSource & { createdAt?: string }) | undefined

  return (
    <div
      data-canvas-no-zoom
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1150,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 440,
          maxHeight: '76vh',
          overflowY: 'auto',
          borderRadius: 14,
          border: `1px solid ${CANVAS_THEME.node.stroke}`,
          background: CANVAS_THEME.node.panel,
          boxShadow: '0 16px 48px rgba(0,0,0,0.5)',
          padding: 18,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ color: CANVAS_THEME.node.text, fontSize: 15, fontWeight: 600 }}>生成详情 · {node.title}</div>
          <button onClick={onClose} title="关闭" style={{ background: 'none', border: 'none', color: CANVAS_THEME.node.muted, cursor: 'pointer', display: 'flex' }}>
            <X size={16} />
          </button>
        </div>

        {imported ? (
          /* 导入节点：只显来源（N73） */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Row label="来源" value={imported.source} />
            {imported.fileName && <Row label="文件名" value={imported.fileName} />}
            {imported.importedAt && <Row label="导入时间" value={new Date(imported.importedAt).toLocaleString('zh-CN')} />}
            <div style={{ color: '#6b6b75', fontSize: 12, marginTop: 4 }}>手动导入的内容不经过模型生成，没有提示词与参数。</div>
          </div>
        ) : gen ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {gen.prompt ? (
              <div>
                <div style={{ ...labelStyle, marginBottom: 6 }}>提示词</div>
                <div
                  style={{
                    background: CANVAS_THEME.node.fill,
                    border: `1px solid ${CANVAS_THEME.toolbar.border}`,
                    borderRadius: 9,
                    padding: 10,
                    color: CANVAS_THEME.node.muted,
                    fontSize: 12.5,
                    lineHeight: 1.6,
                    whiteSpace: 'pre-wrap',
                    maxHeight: 180,
                    overflowY: 'auto',
                  }}
                >
                  {gen.prompt}
                </div>
              </div>
            ) : null}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {Object.entries(FIELD_LABEL).map(([key, label]) => {
                const value = (gen as Record<string, unknown>)[key]
                if (value === undefined || value === null || value === '') return null
                return (
                  <div
                    key={key}
                    style={{
                      background: 'rgba(139,92,246,0.10)',
                      border: '1px solid rgba(139,92,246,0.25)',
                      borderRadius: 8,
                      padding: '5px 10px',
                      color: CANVAS_THEME.toolbar.activeText,
                      fontSize: 12,
                    }}
                  >
                    {label} {String(value)}
                    {key === 'duration' ? 's' : ''}
                  </div>
                )
              })}
              {meta.outputId && (
                <div style={{ background: CANVAS_THEME.toolbar.itemHover, border: `1px solid ${CANVAS_THEME.toolbar.border}`, borderRadius: 8, padding: '5px 10px', color: CANVAS_THEME.node.muted, fontSize: 12 }}>
                  产出 #{meta.outputId}
                </div>
              )}
            </div>

            <div>
              <div style={{ ...labelStyle, marginBottom: 6 }}>参考了 {refs.length} 个节点</div>
              {refs.length === 0 ? (
                <div style={{ color: '#6b6b75', fontSize: 12 }}>无参考（文生）</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {refs.map(({ id, node: refNode }) => (
                    <button
                      key={id}
                      onClick={() => {
                        onJumpTo(id)
                        onClose()
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '7px 10px',
                        borderRadius: 8,
                        border: `1px solid ${CANVAS_THEME.toolbar.border}`,
                        background: CANVAS_THEME.toolbar.itemHover,
                        color: CANVAS_THEME.node.muted,
                        fontSize: 12,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ color: '#6b6b75' }}>{refNode?.type === 'text' ? '文' : refNode?.type === 'video' ? '视' : '图'}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{refNode?.title || id}</span>
                      <span style={{ marginLeft: 'auto', color: '#8b5cf6', fontSize: 11 }}>跳转</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {lastGen?.createdAt || gen.createdAt ? (
              <div style={{ color: '#6b6b75', fontSize: 11.5 }}>生成时间 {new Date((lastGen?.createdAt || gen.createdAt) as string).toLocaleString('zh-CN')}</div>
            ) : null}
            {gen.status && (
              <div style={{ color: '#6b6b75', fontSize: 11.5 }}>
                {gen.status === 'FINAL' ? '已定稿' : '未定稿'} · 产出 #{outputId}
              </div>
            )}
          </div>
        ) : sourceLoading ? (
          <div style={{ color: '#6b6b75', fontSize: 12.5, padding: '8px 0' }}>读取生成信息…</div>
        ) : (
          <div style={{ color: '#6b6b75', fontSize: 12.5, padding: '8px 0' }}>该节点还没有生成记录。</div>
        )}
      </div>
    </div>
  )
}

const labelStyle: React.CSSProperties = { color: CANVAS_THEME.node.muted, fontSize: 12, letterSpacing: 0.5 }

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
      <span style={{ ...labelStyle, flexShrink: 0, width: 56 }}>{label}</span>
      <span style={{ color: CANVAS_THEME.node.muted, fontSize: 13, wordBreak: 'break-all' }}>{value}</span>
    </div>
  )
}
