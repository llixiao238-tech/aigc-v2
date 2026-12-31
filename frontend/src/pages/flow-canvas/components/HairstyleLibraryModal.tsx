import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronLeft, ChevronRight, Copy, ImagePlus, Search, Sparkles, X } from 'lucide-react'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import { findToolById } from '../../workspace/atomicTools'

export interface HairstyleItem {
  id: string
  gender: 'female' | 'male'
  category: string
  name: string
  tags: string[]
  prompt: string
  imageUrl: string
  thumbUrl: string
}

interface HairstyleCatalogPayload {
  version: number
  aspectRatio: string
  layout: string
  total: number
  items: HairstyleItem[]
}

let cachedCatalog: HairstyleItem[] | null = null

async function loadHairstyleCatalog(): Promise<HairstyleItem[]> {
  if (cachedCatalog) return cachedCatalog
  const resp = await fetch('/assets/hairstyles/catalog.json')
  if (!resp.ok) {
    throw new Error(`加载发型库失败 (${resp.status})`)
  }
  const data = (await resp.json()) as HairstyleCatalogPayload
  cachedCatalog = Array.isArray(data?.items) ? data.items : []
  return cachedCatalog
}

export function HairstyleLibraryModal() {
  const open = useCanvasUiStore((s) => s.hairstyleLibOpen)
  const spawnPos = useCanvasUiStore((s) => s.hairstyleLibPos)
  const closeHairstyleLib = useCanvasUiStore((s) => s.closeHairstyleLib)
  const showToast = useCanvasUiStore((s) => s.showToast)

  const [items, setItems] = useState<HairstyleItem[]>(cachedCatalog || [])
  const [loading, setLoading] = useState(false)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [gender, setGender] = useState<'all' | 'female' | 'male'>('female')
  const [category, setCategory] = useState<string>('全部')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draftPrompt, setDraftPrompt] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<'ref' | 'gen' | null>(null)

  useEffect(() => {
    if (!open) {
      setSelectedId(null)
      return
    }
    let cancelled = false
    if (!cachedCatalog) {
      setLoading(true)
      setLoadErr(null)
      loadHairstyleCatalog()
        .then((list) => {
          if (cancelled) return
          setItems(list)
          setLoading(false)
        })
        .catch((err) => {
          if (cancelled) return
          setLoadErr(err instanceof Error ? err.message : '加载发型库失败')
          setLoading(false)
        })
    }
    return () => {
      cancelled = true
    }
  }, [open])

  const counts = useMemo(() => {
    let female = 0
    let male = 0
    for (const it of items) {
      if (it.gender === 'female') female++
      else male++
    }
    return { all: items.length, female, male }
  }, [items])

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const it of items) {
      if (gender !== 'all' && it.gender !== gender) continue
      set.add(it.category)
    }
    return ['全部', ...Array.from(set)]
  }, [items, gender])

  useEffect(() => {
    if (!categories.includes(category)) {
      setCategory('全部')
    }
  }, [categories, category])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((it) => {
      if (gender !== 'all' && it.gender !== gender) return false
      if (category !== '全部' && it.category !== category) return false
      if (!q) return true
      return (
        it.name.toLowerCase().includes(q) ||
        it.id.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        it.prompt.toLowerCase().includes(q) ||
        it.tags.some((t) => t.toLowerCase().includes(q))
      )
    })
  }, [items, gender, category, query])

  const selectedIndex = useMemo(() => {
    if (!selectedId) return -1
    return filtered.findIndex((x) => x.id === selectedId)
  }, [filtered, selectedId])

  const selected = useMemo(() => {
    if (!selectedId) return null
    if (selectedIndex >= 0) return filtered[selectedIndex]
    return items.find((x) => x.id === selectedId) || null
  }, [filtered, items, selectedId, selectedIndex])

  useEffect(() => {
    if (selected) {
      setDraftPrompt(selected.prompt)
    }
  }, [selected?.id])

  const stepSelection = useCallback(
    (delta: number) => {
      if (!selectedId || filtered.length === 0) return
      const cur = selectedIndex >= 0 ? selectedIndex : 0
      const nextIdx = (cur + delta + filtered.length) % filtered.length
      setSelectedId(filtered[nextIdx].id)
    },
    [selectedId, selectedIndex, filtered],
  )

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (selectedId) {
          setSelectedId(null)
        } else {
          closeHairstyleLib()
        }
        return
      }
      if (!selectedId) return
      const target = e.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      if (tag === 'textarea' || tag === 'input') return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        stepSelection(-1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        stepSelection(1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, selectedId, closeHairstyleLib, stepSelection])

  const resolveCanvasPos = () => {
    if (spawnPos) return { x: Math.round(spawnPos.x), y: Math.round(spawnPos.y) }
    const cam = useCanvasGraphStore.getState().cam
    const scale = Math.max(0.25, cam.scale || 1)
    return {
      x: Math.round((-cam.x + window.innerWidth * 0.42) / scale),
      y: Math.round((-cam.y + window.innerHeight * 0.38) / scale),
    }
  }

  const handleCopyPrompt = async () => {
    if (!selected) return
    const text = (draftPrompt || selected.prompt).trim()
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    setCopiedId(selected.id)
    showToast(`已复制「${selected.name}」提示词`)
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === selected.id ? null : cur))
    }, 1800)
  }

  const handleAddToCanvas = async (targetItem: HairstyleItem, withGenerateNode: boolean, promptOverride?: string) => {
    if (busyAction) return
    setBusyAction(withGenerateNode ? 'gen' : 'ref')
    try {
      const materialized = await useCanvasVaultStore.getState().materializeLocalAssetUrl(targetItem.imageUrl)
      if (!materialized) {
        showToast('上传发型参考图失败，请稍后重试')
        return
      }
      const graph = useCanvasGraphStore.getState()
      const pos = resolveCanvasPos()
      const customPrompt = (promptOverride ?? targetItem.prompt).trim()
      const title = `发型参考·${targetItem.name}`

      const createdIds: string[] = []
      graph.runTransaction(
        () => {
          const refNodeId = graph.addEphemeralSourceNode({
            title,
            kind: 'IMAGE',
            fileRef: materialized.fileRef,
            url: materialized.url,
            pos,
            skipUndo: true,
          })
          createdIds.push(refNodeId)

          if (withGenerateNode) {
            const genTool = findToolById('image.generate')
            if (genTool) {
              const genPrompt = `参考图1三视图的发型结构与层次（${customPrompt}），去除单色线稿素模质感，以高质量二次元动画上色风格重新绘制完整角色，补全生动五官与自然光影。`
              const genId = graph.addToolNode(genTool, {
                sourceNodeId: refNodeId,
                prompt: genPrompt,
                label: `角色生图·${targetItem.name}`,
                openPanel: true,
                skipUndo: true,
              })
              createdIds.push(genId)
            }
          }
        },
        {
          toast: withGenerateNode
            ? `已添加「${targetItem.name}」参考图并连入生图节点`
            : `已添加「${targetItem.name}」三视图参考到画布`,
        },
      )

      if (createdIds.length > 0) {
        graph.requestCamera({ kind: 'focus', nodeIds: createdIds, restrained: true })
      }
      setSelectedId(null)
      closeHairstyleLib()
    } catch (err) {
      showToast(err instanceof Error ? err.message : '添加发型参考失败')
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fc-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              if (selectedId) setSelectedId(null)
              else closeHairstyleLib()
            }
          }}
        >
          <motion.div
            className="fc-modal fc-hair-modal"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* 紧凑顶栏：性别切换 + 搜索 + 关闭 */}
            <div className="fc-hair-head">
              <div className="fc-hair-head-left">
                <span className="fc-hair-title">动画发型库</span>
                <div className="fc-hair-seg" role="tablist">
                  {(
                    [
                      ['female', `女性 ${counts.female}`],
                      ['male', `男性 ${counts.male}`],
                      ['all', `全部 ${counts.all}`],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`fc-hair-seg-btn ${gender === val ? 'is-active' : ''}`}
                      onClick={() => setGender(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="fc-hair-head-right">
                <label className="fc-hair-search">
                  <Search size={13} />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索发型、刘海、马尾、狼尾..."
                  />
                  {query && (
                    <button
                      type="button"
                      className="fc-hair-search-clear"
                      onClick={() => setQuery('')}
                      aria-label="清空搜索"
                    >
                      <X size={12} />
                    </button>
                  )}
                </label>
                <button
                  type="button"
                  className="fc-hair-close"
                  onClick={closeHairstyleLib}
                  aria-label="关闭发型库"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* 紧凑分类筛选胶囊 */}
            <div className="fc-hair-cats">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`fc-hair-cat-pill ${category === cat ? 'is-active' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {cat}
                </button>
              ))}
              <span className="fc-hair-count">{filtered.length} 款 · 点击看三视图</span>
            </div>

            {/* 全屏网格浏览区（无常驻底栏遮挡） */}
            <div className="fc-hair-grid-wrap">
              {loading ? (
                <div className="fc-hair-empty">正在加载 200 款发型图鉴...</div>
              ) : loadErr ? (
                <div className="fc-hair-empty">{loadErr}</div>
              ) : filtered.length === 0 ? (
                <div className="fc-hair-empty">没有匹配的发型，换个关键词试试</div>
              ) : (
                <div className="fc-hair-grid">
                  {filtered.map((item) => {
                    const isSel = selectedId === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`fc-hair-card ${isSel ? 'is-selected' : ''}`}
                        onClick={() => setSelectedId(item.id)}
                        onDoubleClick={() => void handleAddToCanvas(item, false)}
                        title={`${item.id} ${item.name}`}
                      >
                        <div className="fc-hair-thumb-box">
                          <img src={item.thumbUrl} alt={item.name} loading="lazy" decoding="async" />
                        </div>
                        <div className="fc-hair-card-meta">
                          <span className="fc-hair-card-name">{item.name}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* 点击卡片后展开：弹窗内居中大号 21:9 三视图详情浮层（支持 ← / → 键连翻） */}
            <AnimatePresence>
              {selected && (
                <motion.div
                  className="fc-hair-detail-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget) setSelectedId(null)
                  }}
                >
                  {filtered.length > 1 && (
                    <button
                      type="button"
                      className="fc-hair-nav-btn is-prev"
                      onClick={() => stepSelection(-1)}
                      aria-label="上一款发型"
                      title="上一款 (←)"
                    >
                      <ChevronLeft size={18} />
                    </button>
                  )}

                  <motion.div
                    key={selected.id}
                    className="fc-hair-detail-card"
                    initial={{ opacity: 0, scale: 0.96, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97, y: 4 }}
                    transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <div className="fc-hair-sheet-hero">
                      <img src={selected.imageUrl} alt={`${selected.name} 三视图`} />
                      <span className="fc-hair-sheet-hint">半侧脸 · 正脸 · 后脑勺（21:9）</span>
                      <button
                        type="button"
                        className="fc-hair-detail-close"
                        onClick={() => setSelectedId(null)}
                        aria-label="返回列表"
                        title="返回列表 (Esc)"
                      >
                        <X size={15} />
                      </button>
                    </div>

                    <div className="fc-hair-detail-body">
                      <div className="fc-hair-detail-top">
                        <div className="fc-hair-detail-heading">
                          <span className="fc-hair-detail-name">{selected.name}</span>
                          <span className="fc-hair-detail-id">{selected.id}</span>
                          {selectedIndex >= 0 && (
                            <span className="fc-hair-detail-pos">
                              {selectedIndex + 1} / {filtered.length}
                            </span>
                          )}
                        </div>
                        <div className="fc-hair-actions">
                          <button
                            type="button"
                            className="fc-hair-btn"
                            onClick={() => void handleCopyPrompt()}
                          >
                            {copiedId === selected.id ? <Check size={13} /> : <Copy size={13} />}
                            <span>{copiedId === selected.id ? '已复制' : '复制提示词'}</span>
                          </button>
                          <button
                            type="button"
                            className="fc-hair-btn"
                            disabled={busyAction !== null}
                            onClick={() => void handleAddToCanvas(selected, false, draftPrompt)}
                          >
                            <ImagePlus size={13} />
                            <span>{busyAction === 'ref' ? '上传中...' : '落为参考图'}</span>
                          </button>
                          <button
                            type="button"
                            className="fc-hair-btn is-primary"
                            disabled={busyAction !== null}
                            onClick={() => void handleAddToCanvas(selected, true, draftPrompt)}
                          >
                            <Sparkles size={13} />
                            <span>{busyAction === 'gen' ? '创建中...' : '连入生图节点'}</span>
                          </button>
                        </div>
                      </div>

                      <textarea
                        className="fc-hair-prompt"
                        value={draftPrompt}
                        onChange={(e) => setDraftPrompt(e.target.value)}
                        rows={2}
                        spellCheck={false}
                        placeholder="可直接微调发型描述词后再复制或填入画布..."
                      />
                    </div>
                  </motion.div>

                  {filtered.length > 1 && (
                    <button
                      type="button"
                      className="fc-hair-nav-btn is-next"
                      onClick={() => stepSelection(1)}
                      aria-label="下一款发型"
                      title="下一款 (→)"
                    >
                      <ChevronRight size={18} />
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
