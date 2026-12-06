import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import {
  ArrowUp,
  Box,
  Download,
  Eye,
  Film,
  Heart,
  History,
  MessageSquarePlus,
  Music,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { api } from '../../api/client'
import { useWorkspaceStore } from './workspaceStore'
import { getPrimaryTake, type WorkspaceRecipe } from './types'

/**
 * 分屏预览与配方浮岛（Flova 1.5 影院级预览结构）：
 * - 上方极简图标操作条 + 中央大视野暗哑幕布（作品为绝对主角）
 * - 下方紧凑「评论微调胶囊 + 提示词配方展开开关」（200ms Grid Accordion 展开，不遮挡画作）
 */
export default function PreviewDrawer() {
  const navigate = useNavigate()
  const {
    projectId,
    nodes,
    previewNodeId,
    previewTakeId,
    previewWidth,
    closePreview,
    setPreviewTakeId,
    setPreviewWidth,
    updateNode,
    deleteNodes,
    setFavoriteTake,
    saveNewRecipe,
    uploadMediaFiles,
    addNodesToChat,
    addNodesToTimeline,
    openConfirm,
  } = useWorkspaceStore()

  const node = useMemo(() => nodes.find((n) => n.id === previewNodeId) ?? null, [nodes, previewNodeId])
  const activeTake = useMemo(() => {
    if (!node) return undefined
    if (previewTakeId) {
      const found = node.takes.find((t) => t.id === previewTakeId)
      if (found) return found
    }
    return getPrimaryTake(node)
  }, [node, previewTakeId])

  const [docMode, setDocMode] = useState<'read' | 'edit'>('read')
  const [docDraft, setDocDraft] = useState('')
  const [recipeOpen, setRecipeOpen] = useState(false)

  const [selectedRecipeVer, setSelectedRecipeVer] = useState<number | ''>('')
  const [recipeMode, setRecipeMode] = useState<'image' | 'video'>('image')
  const [promptDraft, setPromptDraft] = useState('')
  const [modelDraft, setModelDraft] = useState('qwen-image')
  const [aspectDraft, setAspectDraft] = useState('16:9')
  const [resDraft, setResDraft] = useState('2K')
  const [durDraft, setDurDraft] = useState(5)
  const [commentFeedback, setCommentFeedback] = useState('')
  const [refining, setRefining] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!node) return
    if (node.nodeType === 'DOCUMENT') {
      setDocDraft(String(node.content?.markdown || node.description || ''))
      setDocMode('read')
    } else if (node.recipes.length > 0) {
      const latest = node.recipes[node.recipes.length - 1]
      applyRecipeToForm(latest)
    } else {
      setSelectedRecipeVer('')
      setPromptDraft(activeTake?.prompt || node.description || '')
      setRecipeMode(activeTake?.kind === 'VIDEO' ? 'video' : 'image')
      setModelDraft(activeTake?.kind === 'VIDEO' ? 'MiniMax-H3' : 'qwen-image')
    }
  }, [node?.id])

  const applyRecipeToForm = (r: WorkspaceRecipe) => {
    setSelectedRecipeVer(r.version)
    setRecipeMode(r.mode === 'video' ? 'video' : 'image')
    setPromptDraft(r.prompt || '')
    setModelDraft(r.model || (r.mode === 'video' ? 'MiniMax-H3' : 'qwen-image'))
    setAspectDraft(r.aspectRatio || '16:9')
    setResDraft(r.resolution || (r.mode === 'video' ? '1080p' : '2K'))
    setDurDraft(r.durationSec || 5)
  }

  if (!node) return null

  const estimatedCredits =
    recipeMode === 'video'
      ? (resDraft === '1080p' ? 12 : 8) * durDraft
      : resDraft === '4K'
        ? 14
        : 7

  const handleResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = previewWidth
    const onMove = (ev: MouseEvent) => setPreviewWidth(startW + (startX - ev.clientX))
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleCommentRefine = async () => {
    if (!commentFeedback.trim() || refining) return
    setRefining(true)
    try {
      const res = await api<any>('/api/workshop/agent-chat', {
        method: 'POST',
        body: JSON.stringify({
          type: recipeMode,
          userInput: `原提示词：${promptDraft || node.description || node.title}\n修改要求：${commentFeedback.trim()}`,
          feedback: commentFeedback.trim(),
          history: [],
        }),
      })
      const nextPrompt = res?.prompt || promptDraft
      setPromptDraft(nextPrompt)
      await saveNewRecipe(node.id, {
        label: `评论微调 (${commentFeedback.trim().slice(0, 12)})`,
        prompt: nextPrompt,
        model: modelDraft,
        aspectRatio: aspectDraft,
        resolution: resDraft,
        durationSec: recipeMode === 'video' ? durDraft : undefined,
        mode: recipeMode,
        refFileRefs: [],
      })
      setCommentFeedback('')
      setRecipeOpen(true)
    } catch {
      const merged = `${promptDraft ? promptDraft + '\n' : ''}[修改要求] ${commentFeedback.trim()}`
      setPromptDraft(merged)
      setCommentFeedback('')
      setRecipeOpen(true)
    } finally {
      setRefining(false)
    }
  }

  const handleSaveRecipeVersion = async () => {
    await saveNewRecipe(node.id, {
      label: `V${node.recipes.length + 1} · ${recipeMode === 'video' ? '视频' : '画面'}`,
      prompt: promptDraft,
      model: modelDraft,
      aspectRatio: aspectDraft,
      resolution: resDraft,
      durationSec: recipeMode === 'video' ? durDraft : undefined,
      mode: recipeMode,
      refFileRefs: activeTake?.fileRef ? [activeTake.fileRef] : [],
    })
  }

  return (
    <>
      <div className="fws-resizer-v" onMouseDown={handleResize} title="拖拽调整预览宽度" />
      <aside className="fws-island fws-preview" style={{ width: previewWidth }}>
        {/* 顶部标题条 */}
        <div className="fws-preview-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <span style={{ fontSize: 12, color: 'var(--ws-text-3)', fontWeight: 500 }}>预览</span>
            <span style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {node.title}
            </span>
            {activeTake?.creditsCost ? (
              <span className="fws-badge is-credit">-{activeTake.creditsCost}</span>
            ) : null}
          </div>
          <button className="fws-btn is-sm is-square" title="关闭预览" onClick={closePreview}>
            <X size={14} />
          </button>
        </div>

        {/* 轻量化悬浮操作栏 */}
        <div className="fws-preview-toolbar">
          <button className="fws-btn is-sm" title="添加到对话" onClick={() => addNodesToChat([node.id])}>
            <MessageSquarePlus size={13.5} /> 对话
          </button>
          {node.nodeType === 'ASSET' && (
            <button className="fws-btn is-sm" title="添加到剪辑台" onClick={() => void addNodesToTimeline([node.id])}>
              <Film size={13.5} /> 剪辑
            </button>
          )}
          {activeTake && (
            <>
              <button
                className={`fws-btn is-sm ${node.favoriteTakeId === activeTake.id ? 'is-accent-active' : ''}`}
                title="标星「喜欢」设为定稿"
                onClick={() => void setFavoriteTake(node.id, activeTake.id)}
              >
                <Heart size={13} fill={node.favoriteTakeId === activeTake.id ? 'currentColor' : 'none'} />
                <span>{node.favoriteTakeId === activeTake.id ? '已定稿' : '定稿'}</span>
              </button>
              <a className="fws-btn is-sm is-square" href={activeTake.url} download={activeTake.name} title="下载原文件">
                <Download size={13.5} />
              </a>
            </>
          )}
          <div style={{ flex: 1 }} />
          <button
            className="fws-btn is-sm is-square is-danger"
            title="删除节点"
            onClick={() =>
              openConfirm({
                title: '确认删除资源',
                message: `确定要删除「${node.title}」吗？删除后无法恢复。`,
                confirmLabel: '确认删除',
                danger: true,
                onConfirm: () => deleteNodes([node.id]),
              })
            }
          >
            <Trash2 size={13.5} />
          </button>
        </div>

        <div className="fws-preview-body">
          {node.nodeType === 'DOCUMENT' ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button className={`fws-pill ${docMode === 'read' ? 'is-active' : ''}`} onClick={() => setDocMode('read')}>
                    <Eye size={11.5} /> 易读
                  </button>
                  <button className={`fws-pill ${docMode === 'edit' ? 'is-active' : ''}`} onClick={() => setDocMode('edit')}>
                    Markdown
                  </button>
                </div>
                {docMode === 'edit' && (
                  <button
                    className="fws-btn is-sm is-cta"
                    onClick={() => {
                      void updateNode(node.id, { content: { ...node.content, markdown: docDraft } })
                      setDocMode('read')
                    }}
                  >
                    <Save size={13} /> 保存
                  </button>
                )}
              </div>

              {docMode === 'edit' ? (
                <textarea
                  className="fws-textarea fws-mono"
                  rows={20}
                  style={{ flex: 1, lineHeight: 1.65, background: 'var(--ws-stage-matte)' }}
                  value={docDraft}
                  onChange={(e) => setDocDraft(e.target.value)}
                />
              ) : (
                <div
                  className="fws-md-prose"
                  dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(
                      marked.parse(docDraft || '空白文档 · 切换到 Markdown 模式开始编辑。', { async: false }) as string,
                    ),
                  }}
                />
              )}
            </>
          ) : node.nodeType === 'SCENE_3D' ? (
            <div className="fws-preview-stage" style={{ flexDirection: 'column', gap: 12, padding: 28, textAlign: 'center' }}>
              <Box size={40} style={{ color: 'var(--ws-sky)' }} />
              <div style={{ fontWeight: 600, fontSize: 14 }}>{node.title}</div>
              <div style={{ color: 'var(--ws-text-2)', fontSize: 12, maxWidth: 280 }}>
                {node.content?.hint || '进入 Three.js 3D 导演台实时摆机位与 14 关节角色姿态'}
              </div>
              <button
                className="fws-btn is-cta"
                onClick={() => {
                  const epId = node.content?.directorEpisodeId
                  if (projectId && epId) navigate(`/workshop/${projectId}/episodes/${epId}/director`)
                }}
              >
                <Box size={14} /> 启动 3D 导演台
              </button>
            </div>
          ) : (
            <>
              {/* 暗哑影院主幕布 */}
              <div className="fws-preview-stage">
                {activeTake ? (
                  activeTake.kind === 'VIDEO' ? (
                    <video key={activeTake.url} src={activeTake.url} controls />
                  ) : activeTake.kind === 'AUDIO' || activeTake.kind === 'MUSIC' ? (
                    <div style={{ padding: 20, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                      <Music size={34} style={{ color: 'var(--ws-accent)' }} />
                      <audio controls src={activeTake.url} style={{ width: '100%' }} />
                    </div>
                  ) : (
                    <img src={activeTake.url} alt={activeTake.name} />
                  )
                ) : (
                  <div style={{ padding: 28, textAlign: 'center', color: 'var(--ws-text-3)', fontSize: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                    <span>暂无媒体版本</span>
                    <button className="fws-btn is-sm is-outline" onClick={() => fileInputRef.current?.click()}>
                      <Upload size={13} /> 上传本地图片 / 视频
                    </button>
                  </div>
                )}
              </div>

              {/* 多候选版本胶片条 */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="fws-mono" style={{ fontSize: 11, color: 'var(--ws-text-3)' }}>
                  候选版本 ({node.takes.length})
                </span>
                <button className="fws-pill" onClick={() => fileInputRef.current?.click()}>
                  <Upload size={11} /> 上传新版本
                </button>
              </div>

              {node.takes.length > 0 && (
                <div className="fws-take-strip">
                  {node.takes.map((t) => {
                    const isFav = node.favoriteTakeId === t.id
                    const isCur = activeTake?.id === t.id
                    return (
                      <div
                        key={t.id}
                        className={`fws-take-thumb ${isFav ? 'is-fav' : ''}`}
                        style={{ width: 84, height: 52, outline: isCur ? '1.5px solid var(--ws-cta-bg)' : undefined }}
                        onClick={() => setPreviewTakeId(t.id)}
                      >
                        {t.kind === 'VIDEO' ? (
                          <video src={t.url} muted preload="metadata" />
                        ) : t.kind === 'AUDIO' || t.kind === 'MUSIC' ? (
                          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ws-accent)' }}>
                            <Music size={17} />
                          </div>
                        ) : (
                          <img src={t.url} alt={t.name} />
                        )}
                        <span className="fws-take-label">{t.name}</span>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Grid Accordion 平滑展开的配方版本与参数面板 */}
              <div className={`fws-accordion ${recipeOpen ? 'is-open' : ''}`}>
                <div className="fws-accordion-inner">
                  <div className="fws-recipe-box">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <History size={13} /> 配方版本
                      </span>
                      {node.recipes.length > 0 && (
                        <select
                          className="fws-select fws-mono"
                          style={{ width: 'auto', height: 24, padding: '0 6px', fontSize: 11 }}
                          value={selectedRecipeVer}
                          onChange={(e) => {
                            const found = node.recipes.find((r) => r.version === Number(e.target.value))
                            if (found) applyRecipeToForm(found)
                          }}
                        >
                          {node.recipes.map((r) => (
                            <option key={r.version} value={r.version}>
                              V{r.version} · {r.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        className={`fws-pill ${recipeMode === 'image' ? 'is-active' : ''}`}
                        onClick={() => { setRecipeMode('image'); setModelDraft('qwen-image'); setResDraft('2K') }}
                      >
                        画面
                      </button>
                      <button
                        className={`fws-pill ${recipeMode === 'video' ? 'is-active' : ''}`}
                        onClick={() => { setRecipeMode('video'); setModelDraft('MiniMax-H3'); setResDraft('1080p') }}
                      >
                        视频
                      </button>
                    </div>

                    <textarea
                      className="fws-textarea"
                      rows={4}
                      value={promptDraft}
                      onChange={(e) => setPromptDraft(e.target.value)}
                      placeholder="在此编写或回退提示词..."
                    />

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <select className="fws-select" value={modelDraft} onChange={(e) => setModelDraft(e.target.value)}>
                        {recipeMode === 'image' ? (
                          <>
                            <option value="qwen-image">Qwen Image</option>
                            <option value="doubao-seedream-5-0-260128">Seedream 5.0</option>
                            <option value="doubao-seedream-5-0-pro-260628">Seedream 5.0 Pro</option>
                          </>
                        ) : (
                          <>
                            <option value="MiniMax-H3">MiniMax H3</option>
                            <option value="doubao-seedance-2-0">Seedance 2.0</option>
                            <option value="wan3.0-video">万相 3.0</option>
                          </>
                        )}
                      </select>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <select className="fws-select fws-mono" value={aspectDraft} onChange={(e) => setAspectDraft(e.target.value)}>
                          <option value="16:9">16:9</option>
                          <option value="9:16">9:16</option>
                          <option value="1:1">1:1</option>
                        </select>
                        <select className="fws-select fws-mono" value={resDraft} onChange={(e) => setResDraft(e.target.value)}>
                          {recipeMode === 'image' ? (
                            <>
                              <option value="2K">2K</option>
                              <option value="4K">4K</option>
                            </>
                          ) : (
                            <>
                              <option value="720p">720p</option>
                              <option value="1080p">1080p</option>
                            </>
                          )}
                        </select>
                      </div>
                    </div>

                    {recipeMode === 'video' && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--ws-text-2)' }}>
                        <span>视频时长（秒）</span>
                        <input
                          type="number"
                          min={2}
                          max={15}
                          className="fws-input fws-mono"
                          style={{ width: 68 }}
                          value={durDraft}
                          onChange={(e) => setDurDraft(Math.max(2, Math.min(15, Number(e.target.value) || 5)))}
                        />
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 2 }}>
                      <span className="fws-mono" style={{ fontSize: 11.5, color: 'var(--ws-text-3)' }}>
                        预计 <strong style={{ color: 'var(--ws-text-1)' }}>{estimatedCredits}</strong> 积分
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="fws-btn is-sm is-outline" onClick={() => void handleSaveRecipeVersion()}>
                          <Save size={12.5} /> 存版本
                        </button>
                        <button
                          className="fws-btn is-sm is-cta"
                          onClick={() => {
                            void handleSaveRecipeVersion()
                            addNodesToChat([node.id])
                          }}
                        >
                          <Sparkles size={12.5} /> 生成
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Flova 风格底部紧凑交互条（资产节点专属） */}
        {node.nodeType === 'ASSET' && (
          <div className="fws-preview-dock">
            <div className="fws-comment-bar">
              <input
                value={commentFeedback}
                onChange={(e) => setCommentFeedback(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCommentRefine()
                }}
                placeholder="输入修改要求，迭代画面配方..."
              />
              <button
                className="fws-circle-send"
                disabled={refining || !commentFeedback.trim()}
                onClick={() => void handleCommentRefine()}
                title="提交微调"
              >
                <ArrowUp size={13.5} strokeWidth={2.4} />
              </button>
            </div>
            <button
              className={`fws-btn is-sm ${recipeOpen ? 'is-accent-active' : 'is-outline'}`}
              onClick={() => setRecipeOpen((v) => !v)}
              title="展开或收起提示词配方与历史版本"
            >
              <SlidersHorizontal size={13} />
              <span>配方{node.recipes.length ? ` V${node.recipes.length}` : ''}</span>
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,video/*,audio/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const files = Array.from(e.target.files || [])
            if (files.length) void uploadMediaFiles(files, { targetNodeId: node.id })
            e.target.value = ''
          }}
        />
      </aside>
    </>
  )
}
