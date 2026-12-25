import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, Search, Sparkles, User, X } from 'lucide-react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { api } from '../api/client'
import { Spinner } from '../components/motion'
import { resolveMediaUrl } from '../lib/mediaUrl'

marked.setOptions({ gfm: true, breaks: true })

/* ============================ Types ============================ */

interface SkillCard {
  id: number
  name: string
  description: string
  categoryId: string
  categoryName: string
  authorName: string
  inputHint: string
  coverUrl: string
  refCount: number
  tokenEstimate: number
}

interface SkillCategory {
  id: string
  name: string
  count: number
}

interface SkillDetail extends SkillCard {
  authorAvatar: string
  modelTags: string
  contentMd: string
  sourceUrl: string
}

interface SkillReference {
  id: number
  name: string
  tokenEstimate: number
  loaded: boolean
}

interface SkillListResponse {
  items: SkillCard[]
  total: number
  page: number
  size: number
}

/* ============================ Markdown ============================ */

function MarkdownBlock({ source }: { source: string }) {
  const html = useMemo(() => {
    if (!source.trim()) return ''
    const raw = marked.parse(source) as string
    return DOMPurify.sanitize(raw)
  }, [source])

  if (!html) {
    return <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>暂无内容</div>
  }
  return <div className="skill-md" dangerouslySetInnerHTML={{ __html: html }} />
}

/* ============================ Reference row ============================ */

function ReferenceRow({ skillId, reference }: { skillId: number; reference: SkillReference }) {
  const [open, setOpen] = useState(false)
  const [content, setContent] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (!next || content !== null || loading) return
    setLoading(true)
    setError('')
    try {
      const data = await api<{ contentMd: string; loaded: boolean }>(
        `/api/skills/${skillId}/references/${reference.id}`,
      )
      setContent(data.contentMd || '')
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      style={{
        border: '1px solid var(--border-subtle)',
        borderRadius: 12,
        background: 'var(--bg-secondary)',
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        onClick={toggle}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '11px 14px',
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          color: 'var(--text-primary)',
          fontSize: 13,
          textAlign: 'left',
        }}
      >
        <BookOpen size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        <span style={{ flex: 1, fontWeight: 550 }}>{reference.name}</span>
        {reference.tokenEstimate > 0 && (
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>≈{reference.tokenEstimate} tokens</span>
        )}
        <ChevronDown
          size={15}
          style={{
            color: 'var(--text-muted)',
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.18s ease',
          }}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{ padding: '4px 16px 16px', borderTop: '1px solid var(--border-subtle)' }}>
              {loading && (
                <div style={{ paddingTop: 12, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                  <Spinner size="sm" />
                  读取参考文档
                </div>
              )}
              {error && <div style={{ paddingTop: 10, fontSize: 12, color: 'var(--error)' }}>{error}</div>}
              {!loading && !error && content !== null && (
                content.trim()
                  ? <MarkdownBlock source={content} />
                  : <div style={{ paddingTop: 10, fontSize: 12, color: 'var(--text-muted)' }}>
                      该参考文档尚未抓取到正文（需要来源站点登录态）
                    </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================ Detail drawer ============================ */

function SkillDrawer({ skillId, onClose }: { skillId: number | null; onClose: () => void }) {
  const { data: detail, isLoading } = useQuery({
    queryKey: ['skill-detail', skillId],
    queryFn: () => api<SkillDetail>(`/api/skills/${skillId}`),
    enabled: skillId != null,
    staleTime: 5 * 60 * 1000,
  })
  const { data: references } = useQuery({
    queryKey: ['skill-references', skillId],
    queryFn: () => api<SkillReference[]>(`/api/skills/${skillId}/references`),
    enabled: skillId != null,
    staleTime: 5 * 60 * 1000,
  })

  return (
    <AnimatePresence>
      {skillId != null && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(8, 10, 14, 0.45)',
              backdropFilter: 'blur(4px)',
              zIndex: 900,
            }}
          />
          <motion.aside
            initial={{ x: 48, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 48, opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              width: 'min(720px, 92vw)',
              background: 'var(--bg-card)',
              borderLeft: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-hover)',
              zIndex: 901,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                padding: '18px 22px 14px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Sparkles size={16} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontSize: 17, fontWeight: 650, letterSpacing: '-0.01em' }}>
                    {detail?.name || '技能详情'}
                  </span>
                  {detail?.categoryName && (
                    <span
                      style={{
                        fontSize: 11,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: 'var(--accent-light)',
                        color: 'var(--accent)',
                      }}
                    >
                      {detail.categoryName}
                    </span>
                  )}
                </div>
                {detail?.description && (
                  <div style={{ marginTop: 6, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                    {detail.description}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                style={{
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-secondary)',
                  borderRadius: 10,
                  width: 32,
                  height: 32,
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  color: 'var(--text-secondary)',
                  flexShrink: 0,
                }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ flex: 1, overflow: 'auto', padding: '18px 22px 28px' }}>
              {isLoading ? (
                <div style={{ padding: '40px 0', display: 'flex', justifyContent: 'center' }}>
                  <Spinner />
                </div>
              ) : (
                <>
                  {detail?.inputHint && (
                    <div
                      style={{
                        marginBottom: 16,
                        padding: '10px 14px',
                        borderRadius: 12,
                        background: 'var(--accent-light)',
                        fontSize: 12.5,
                        color: 'var(--text-secondary)',
                        lineHeight: 1.6,
                      }}
                    >
                      <span style={{ color: 'var(--accent)', fontWeight: 600 }}>试试这样说：</span>
                      {detail.inputHint}
                    </div>
                  )}

                  <MarkdownBlock source={detail?.contentMd || ''} />

                  <div style={{ marginTop: 22 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12,
                        color: 'var(--text-muted)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        marginBottom: 10,
                      }}
                    >
                      <BookOpen size={13} />
                      参考文档 {references ? `(${references.length})` : ''}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {(references || []).map((ref) => (
                        <ReferenceRow key={ref.id} skillId={skillId!} reference={ref} />
                      ))}
                      {references && references.length === 0 && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>该技能没有参考文档</div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}

/* ============================ Page ============================ */

const PAGE_SIZE = 24

export default function SkillsPage({ embedded = false }: { embedded?: boolean }) {
  const [keyword, setKeyword] = useState('')
  const [debounced, setDebounced] = useState('')
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(0)
  const [activeId, setActiveId] = useState<number | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(keyword.trim())
      setPage(0)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [keyword])

  const { data: categories } = useQuery({
    queryKey: ['skill-categories'],
    queryFn: () => api<SkillCategory[]>('/api/skills/categories'),
    staleTime: 10 * 60 * 1000,
  })

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['skills', debounced, category, page],
    queryFn: () =>
      api<SkillListResponse>(
        `/api/skills?q=${encodeURIComponent(debounced)}&category=${encodeURIComponent(category)}&page=${page}&size=${PAGE_SIZE}`,
      ),
    staleTime: 60 * 1000,
  })

  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div style={embedded ? undefined : { height: '100%', overflow: 'auto', padding: '28px 32px 48px' }}>
      <div style={embedded ? undefined : { maxWidth: 1280, margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            alignItems: embedded ? 'center' : 'flex-end',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          <div>
            {!embedded && (
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.03em', display: 'flex', alignItems: 'center', gap: 10 }}>
                <Sparkles size={24} style={{ color: 'var(--accent)' }} />
                技能库
              </h1>
            )}
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: embedded ? 0 : 6 }}>
              创作技法与工作流 · 主文档按需展开，参考文档点开才加载
            </div>
          </div>
          <div style={{ position: 'relative', width: 300 }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索技能名称、简介、作者"
              style={{
                width: '100%',
                height: 38,
                paddingLeft: 34,
                paddingRight: 12,
                borderRadius: 10,
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: 13,
                outline: 'none',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '20px 0 18px' }}>
          {[{ id: '', name: '全部', count: total }, ...(categories || [])].map((cat) => {
            const active = category === cat.id
            return (
              <button
                key={cat.id || 'all'}
                type="button"
                onClick={() => {
                  setCategory(cat.id)
                  setPage(0)
                }}
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  border: `1px solid ${active ? 'var(--accent)' : 'var(--border-subtle)'}`,
                  background: active ? 'var(--accent)' : 'var(--bg-secondary)',
                  color: active ? '#fff' : 'var(--text-secondary)',
                  fontSize: 12,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {cat.name}
                <span style={{ opacity: 0.65, marginLeft: 5 }}>{cat.count}</span>
              </button>
            )
          })}
        </div>

        {isLoading ? (
          <div style={{ padding: '60px 0', display: 'flex', justifyContent: 'center' }}>
            <Spinner size="lg" />
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(248px, 1fr))',
                gap: 16,
                opacity: isFetching ? 0.6 : 1,
                transition: 'opacity 0.2s ease',
              }}
            >
              {(data?.items || []).map((skill) => (
                <motion.button
                  key={skill.id}
                  type="button"
                  whileHover={{ y: -2 }}
                  onClick={() => setActiveId(skill.id)}
                  style={{
                    textAlign: 'left',
                    padding: 0,
                    borderRadius: 'var(--radius-card)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-card)',
                    boxShadow: 'var(--shadow-card)',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div
                    style={{
                      position: 'relative',
                      height: 108,
                      background: 'linear-gradient(135deg, var(--accent-light), var(--bg-secondary))',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    {skill.coverUrl ? (
                      <img
                        src={resolveMediaUrl(skill.coverUrl, { w: 480 })}
                        alt={skill.name}
                        loading="lazy"
                        decoding="async"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      <Sparkles size={26} style={{ color: 'var(--accent)' }} />
                    )}
                  </div>
                  <div style={{ padding: '12px 14px 14px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 14, fontWeight: 620, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {skill.name}
                      </span>
                      {skill.categoryName && (
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: '1px 6px',
                            borderRadius: 6,
                            background: 'var(--bg-hover)',
                            color: 'var(--text-muted)',
                            flexShrink: 0,
                          }}
                        >
                          {skill.categoryName}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        lineHeight: 1.55,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        minHeight: 37,
                      }}
                    >
                      {skill.description || '暂无简介'}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        marginTop: 'auto',
                        fontSize: 11,
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 }}>
                        <User size={12} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {skill.authorName || '未知作者'}
                        </span>
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                        <BookOpen size={12} />
                        {skill.refCount}
                      </span>
                    </div>
                  </div>
                </motion.button>
              ))}
            </div>

            {total === 0 && (
              <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                没有匹配的技能
              </div>
            )}

            {totalPages > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 26 }}>
                <button
                  type="button"
                  disabled={page <= 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 4, padding: '7px 12px', borderRadius: 9,
                    border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)',
                    color: page <= 0 ? 'var(--text-muted)' : 'var(--text-primary)', fontSize: 12.5,
                    cursor: page <= 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  <ChevronLeft size={14} /> 上一页
                </button>
                <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  {page + 1} / {totalPages} · 共 {total} 个技能
                </span>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 4, padding: '7px 12px', borderRadius: 9,
                    border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)',
                    color: page + 1 >= totalPages ? 'var(--text-muted)' : 'var(--text-primary)', fontSize: 12.5,
                    cursor: page + 1 >= totalPages ? 'not-allowed' : 'pointer',
                  }}
                >
                  下一页 <ChevronRight size={14} />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <SkillDrawer skillId={activeId} onClose={() => setActiveId(null)} />

      <style>{`
        .skill-md { font-size: 13.5px; line-height: 1.75; color: var(--text-secondary); word-break: break-word; }
        .skill-md h1, .skill-md h2, .skill-md h3, .skill-md h4 { color: var(--text-primary); letter-spacing: -0.01em; line-height: 1.35; margin: 22px 0 10px; }
        .skill-md h1 { font-size: 21px; }
        .skill-md h2 { font-size: 17px; }
        .skill-md h3 { font-size: 15px; }
        .skill-md h4 { font-size: 13.5px; }
        .skill-md p { margin: 8px 0; }
        .skill-md ul, .skill-md ol { padding-left: 20px; margin: 8px 0; }
        .skill-md li { margin: 3px 0; }
        .skill-md code { font-family: var(--font-mono); font-size: 12px; background: var(--bg-hover); padding: 1px 5px; border-radius: 5px; }
        .skill-md pre { background: var(--bg-secondary); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 12px 14px; overflow: auto; }
        .skill-md pre code { background: transparent; padding: 0; }
        .skill-md blockquote { margin: 10px 0; padding: 4px 14px; border-left: 3px solid var(--accent); color: var(--text-muted); background: var(--bg-secondary); border-radius: 0 8px 8px 0; }
        .skill-md table { border-collapse: collapse; width: 100%; margin: 10px 0; font-size: 12.5px; }
        .skill-md th, .skill-md td { border: 1px solid var(--border-subtle); padding: 6px 10px; text-align: left; }
        .skill-md th { background: var(--bg-secondary); color: var(--text-primary); font-weight: 600; }
        .skill-md a { color: var(--info); }
        .skill-md hr { border: none; border-top: 1px solid var(--border-subtle); margin: 18px 0; }
      `}</style>
    </div>
  )
}
