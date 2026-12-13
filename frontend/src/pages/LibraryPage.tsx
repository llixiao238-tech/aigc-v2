import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Upload,
  Search,
  Trash2,
  Image as ImageIcon,
  Video,
  Eye,
  Download,
  Pencil,
  Film,
  User,
  MapPin,
  Package,
  FolderOpen,
  Check,
} from 'lucide-react'
import { api, uploadFile } from '../api/client'
import { Spinner } from '../components/motion'
import { AnimatePresence, motion } from 'motion/react'
import { AppleModal, EmptyState, ErrorBanner, Field } from '../components/ui/apple-ui'
import { feedback } from '../components/ui/feedback'
import SkillsPanel from './account/SkillsPanel'
import SkillsPage from './SkillsPage'

/* ============================ Types ============================ */

type AssetCategory = 'ROLE' | 'SCENE' | 'PROP' | 'OTHER'
type WorkType = 'IMAGE' | 'VIDEO'

interface Asset {
  id: string
  name?: string
  category?: AssetCategory
  thumbnail?: string
  url?: string
  imageUrl?: string
  previewUrl?: string
  fileRef?: string
  thumbnailRef?: string
  tags?: string[] | string
  createdAt?: string
}

interface Work {
  id: string
  projectId?: string
  projectName?: string
  episodeName?: string
  shotNumber?: number
  shotNo?: number
  type?: WorkType
  thumbnail?: string
  url?: string
  fileUrl?: string
  previewUrl?: string
  createdAt?: string
}

interface WorksGroup {
  projectId: string
  projectName: string
  works: Work[]
}

/* ============================ Helpers ============================ */

const CATEGORY_META: Record<
  AssetCategory,
  { label: string; color: string; bg: string }
> = {
  ROLE: { label: '角色', color: 'var(--info)', bg: 'var(--info-light)' },
  SCENE: { label: '场景', color: 'var(--success)', bg: 'var(--success-light)' },
  PROP: { label: '道具', color: 'var(--warning)', bg: 'var(--warning-light)' },
  OTHER: { label: '其他', color: 'var(--text-secondary)', bg: 'var(--bg-hover)' },
}

const ASSET_CATEGORIES: { value: AssetCategory | 'ALL'; label: string }[] = [
  { value: 'ALL', label: '全部' },
  { value: 'ROLE', label: '角色' },
  { value: 'SCENE', label: '场景' },
  { value: 'PROP', label: '道具' },
  { value: 'OTHER', label: '其他' },
]

const WORK_TYPES: { value: WorkType | 'ALL'; label: string }[] = [
  { value: 'ALL', label: '全部' },
  { value: 'IMAGE', label: '图片' },
  { value: 'VIDEO', label: '视频' },
]

function getAssetThumb(a: Asset): string | undefined {
  const raw = a.thumbnail || a.url || a.imageUrl || a.previewUrl || a.thumbnailRef || a.fileRef
  if (!raw) return undefined
  if (/^https?:\/\//.test(raw)) return raw
  if (/^mock:\/\//.test(raw)) return raw
  return '/api/files/' + raw
}

function getWorkThumb(w: Work): string | undefined {
  return w.thumbnail || w.url || w.fileUrl || w.previewUrl
}

function getShotNo(w: Work): number | undefined {
  if (w.shotNumber != null) return w.shotNumber
  if (w.shotNo != null) return w.shotNo
  return undefined
}

function parseTags(asset: Asset): string[] {
  if (!asset.tags) return []
  if (Array.isArray(asset.tags)) return asset.tags
  try { return JSON.parse(asset.tags) } catch { return [] }
}

/* ============================ Page ============================ */

type LibraryTab = 'assets' | 'works' | 'skills' | 'presets'

export default function LibraryPage({ initialTab }: { initialTab?: LibraryTab }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const derivedTab: LibraryTab = useMemo(() => {
    if (location.pathname.startsWith('/skills')) return 'skills'
    const qp = searchParams.get('tab')
    if (qp === 'works' || qp === 'skills' || qp === 'presets' || qp === 'assets') {
      return qp
    }
    return initialTab ?? 'assets'
  }, [initialTab, location.pathname, searchParams])

  const [activeTab, setActiveTab] = useState<LibraryTab>(derivedTab)

  useEffect(() => {
    setActiveTab(derivedTab)
  }, [derivedTab])

  const selectTab = (next: LibraryTab) => {
    setActiveTab(next)
    if (next === 'skills') {
      navigate('/library?tab=skills', { replace: true })
    } else if (next === 'assets') {
      navigate('/library', { replace: true })
    } else {
      navigate(`/library?tab=${next}`, { replace: true })
    }
  }

  const queryClient = useQueryClient()
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadFileData, setUploadFileData] = useState<File | null>(null)
  const [uploadPreview, setUploadPreview] = useState('')
  const [uploadName, setUploadName] = useState('')
  const [uploadCategory, setUploadCategory] = useState<AssetCategory>('OTHER')
  const [uploadTags, setUploadTags] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [uploading, setUploading] = useState(false)

  return (
    <div style={{ position: 'relative', height: '100%', overflow: 'auto' }}>
      <div style={{ position: 'relative', zIndex: 1, padding: 24, minHeight: '100%' }}>
        <style>{`
          .cl-asset-card {
            position: relative;
            background: var(--bg-card);
            border: 1px solid var(--border-subtle);
            border-radius: var(--radius-card);
            box-shadow: var(--shadow-card);
            overflow: hidden;
            transition: transform 280ms cubic-bezier(0.22,1,0.36,1),
              box-shadow 280ms ease, border-color 280ms ease;
          }
          .cl-asset-card:hover {
            transform: translateY(-4px);
            box-shadow: var(--shadow-hover);
            border-color: var(--border-default);
          }
          .cl-asset-card.is-selected {
            border-color: var(--accent);
            box-shadow: 0 0 0 3px var(--accent-light), var(--shadow-hover);
          }
          .cl-thumb { transition: transform 600ms cubic-bezier(0.22,1,0.36,1); }
          .cl-asset-card:hover .cl-thumb { transform: scale(1.05); }
          .cl-type-pill {
            padding: 6px 15px; border-radius: 9999px; border: none;
            background: transparent; color: var(--text-secondary);
            font-size: 13px; font-weight: 500; cursor: pointer;
            transition: background 180ms ease, color 180ms ease; white-space: nowrap;
          }
          .cl-type-pill:hover { color: var(--text-primary); }
          .cl-type-pill.is-active {
            background: var(--accent-light); color: var(--accent); font-weight: 600;
          }
          .cl-stat-card {
            background: var(--bg-card);
            border: 1px solid var(--border-subtle);
            border-radius: var(--radius-card);
            box-shadow: var(--shadow-card);
            padding: 18px 20px;
            transition: transform 260ms cubic-bezier(0.22,1,0.36,1),
              border-color 260ms ease, box-shadow 260ms ease;
          }
          .cl-stat-card:hover {
            transform: translateY(-2px);
            border-color: var(--border-default);
            box-shadow: var(--shadow-hover);
          }
          .lib-tab {
            position: relative;
            border: none;
            background: transparent;
            padding: 6px 15px;
            border-radius: 9999px;
            font-size: 13px;
            font-weight: 500;
            color: var(--text-secondary);
            cursor: pointer;
            white-space: nowrap;
            transition: color 180ms ease;
          }
          .lib-tab.is-active {
            background: var(--bg-card);
            color: var(--text-primary);
            font-weight: 600;
            box-shadow: 0 1px 3px rgba(0,0,0,0.12);
          }
          .lib-work-card {
            position: relative;
            background: var(--bg-card);
            border: 1px solid var(--border-subtle);
            border-radius: var(--radius-card);
            box-shadow: var(--shadow-card);
            overflow: hidden;
            transition: transform 280ms cubic-bezier(0.22,1,0.36,1),
              box-shadow 280ms ease, border-color 280ms ease;
          }
          .lib-work-card:hover {
            transform: translateY(-4px);
            box-shadow: var(--shadow-hover);
            border-color: var(--border-default);
          }
          .lib-work-card.is-selected {
            border-color: var(--accent);
            box-shadow: 0 0 0 3px var(--accent-light), var(--shadow-hover);
          }
          .cl-work-thumb { transition: transform 600ms cubic-bezier(0.22,1,0.36,1); }
          .lib-work-card:hover .cl-work-thumb { transform: scale(1.05); }
        `}</style>

        {/* ===== Header ===== */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 24,
            marginBottom: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.03em' }}>
              资产
            </h1>
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              素材资产、作品成品、创作技能与风格预设
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {activeTab === 'assets' && (
              <button
                className="btn btn-secondary"
                style={{ height: 38, padding: '0 16px', gap: 7 }}
                onClick={() => setUploadOpen(true)}
              >
                <Upload size={14} />
                上传素材
              </button>
            )}
          </div>
        </div>

        <div style={{ height: 1, background: 'var(--border-subtle)', margin: '20px 0' }} />

        {/* ===== Tabs (Segmented Control) ===== */}
        <div
          role="tablist"
          aria-label="资产与技能分类"
          style={{
            display: 'flex',
            gap: 2,
            padding: 3,
            background: 'var(--bg-hover)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 9999,
            width: 'fit-content',
            marginBottom: 18,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'assets'}
            className={`lib-tab${activeTab === 'assets' ? ' is-active' : ''}`}
            onClick={() => selectTab('assets')}
          >
            素材资产
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'works'}
            className={`lib-tab${activeTab === 'works' ? ' is-active' : ''}`}
            onClick={() => selectTab('works')}
          >
            作品成品
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'skills'}
            className={`lib-tab${activeTab === 'skills' ? ' is-active' : ''}`}
            onClick={() => selectTab('skills')}
          >
            创作技能
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'presets'}
            className={`lib-tab${activeTab === 'presets' ? ' is-active' : ''}`}
            onClick={() => selectTab('presets')}
          >
            风格预设
          </button>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === 'assets' ? (
              <AssetsTab />
            ) : activeTab === 'works' ? (
              <WorksTab />
            ) : activeTab === 'skills' ? (
              <SkillsPage embedded />
            ) : (
              <SkillsPanel />
            )}
          </motion.div>
        </AnimatePresence>

        {/* ===== Upload Modal ===== */}
        <AnimatePresence>
          {uploadOpen && (
            <AppleModal
              title="上传素材"
              icon={Upload}
              onClose={() => {
                if (!uploading) {
                  setUploadOpen(false)
                  setUploadFileData(null)
                  setUploadPreview('')
                  setUploadName('')
                  setUploadCategory('OTHER')
                  setUploadTags('')
                  setUploadError('')
                }
              }}
              width={520}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* File picker */}
                <div>
                  <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 6, display: 'block' }}>
                    选择文件<span style={{ color: 'var(--error)', marginLeft: 2 }}>*</span>
                  </label>
                  <label
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      height: 140,
                      border: '2px dashed var(--border-default)',
                      borderRadius: 12,
                      cursor: 'pointer',
                      background: 'var(--bg-hover)',
                      transition: 'border-color 180ms ease',
                      overflow: 'hidden',
                    }}
                    onDragOver={(e) => { e.preventDefault(); e.currentTarget.style.borderColor = 'var(--accent)' }}
                    onDragLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border-default)' }}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.currentTarget.style.borderColor = 'var(--border-default)'
                      const file = e.dataTransfer.files[0]
                      if (file) {
                        setUploadFileData(file)
                        setUploadPreview(URL.createObjectURL(file))
                      }
                    }}
                  >
                    {uploadPreview ? (
                      <img
                        src={uploadPreview}
                        alt="preview"
                        style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                      />
                    ) : (
                      <>
                        <Upload size={28} color="var(--text-muted)" />
                        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                          点击选择或拖拽文件到此处
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          支持 PNG / JPG / JPEG
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/jpg"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) {
                          setUploadFileData(file)
                          setUploadPreview(URL.createObjectURL(file))
                        }
                      }}
                    />
                  </label>
                </div>

                {/* Name */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                    素材名称
                  </label>
                  <input
                    className="input"
                    value={uploadName}
                    onChange={(e) => setUploadName(e.target.value)}
                    placeholder="选填，默认为文件名"
                    style={{ height: 38, fontSize: 13.5, padding: '0 12px' }}
                  />
                </div>

                {/* Category */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                    分类
                  </label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(['ROLE', 'SCENE', 'PROP', 'OTHER'] as AssetCategory[]).map((c) => (
                      <button
                        key={c}
                        className={`cl-type-pill${uploadCategory === c ? ' is-active' : ''}`}
                        onClick={() => setUploadCategory(c)}
                      >
                        {CATEGORY_META[c].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tags */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                    标签
                  </label>
                  <input
                    className="input"
                    value={uploadTags}
                    onChange={(e) => setUploadTags(e.target.value)}
                    placeholder="用逗号分隔，如：古装,武侠,主角"
                    style={{ height: 38, fontSize: 13.5, padding: '0 12px' }}
                  />
                </div>

                {uploadError && (
                  <div style={{ fontSize: 13, color: 'var(--error)' }}>{uploadError}</div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button
                    className="btn btn-secondary"
                    style={{ height: 38, padding: '0 18px' }}
                    disabled={uploading}
                    onClick={() => {
                      setUploadOpen(false)
                      setUploadFileData(null)
                      setUploadPreview('')
                      setUploadName('')
                      setUploadCategory('OTHER')
                      setUploadTags('')
                      setUploadError('')
                    }}
                  >
                    取消
                  </button>
                  <button
                    className="btn btn-primary"
                    style={{ height: 38, padding: '0 18px', gap: 6 }}
                    disabled={!uploadFileData || uploading}
                    onClick={async () => {
                      if (!uploadFileData) return
                      setUploading(true)
                      setUploadError('')
                      try {
                        const safeName = uploadName.trim() || uploadFileData.name.replace(/\.[^.]+$/, '')
                        const tags = uploadTags.split(',').map((t) => t.trim()).filter(Boolean)
                        const params = new URLSearchParams({ name: safeName, category: uploadCategory })
                        tags.forEach((t) => params.append('tags', t))
                        await uploadFile(`/api/library/assets/upload?${params.toString()}`, uploadFileData, 'file')
                        setUploadOpen(false)
                        setUploadFileData(null)
                        setUploadPreview('')
                        setUploadName('')
                        setUploadCategory('OTHER')
                        setUploadTags('')
                        setUploadError('')
                        queryClient.invalidateQueries({ queryKey: ['library-assets'] })
                      } catch (err: any) {
                        setUploadError(err?.message || '上传失败')
                      } finally {
                        setUploading(false)
                      }
                    }}
                  >
                    {uploading ? <Spinner size="sm" /> : <Upload size={14} />}
                    {uploading ? '上传中...' : '确认上传'}
                  </button>
                </div>
              </div>
            </AppleModal>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

/* ============================ Assets Tab ============================ */

function AssetsTab() {
  const queryClient = useQueryClient()
  const [category, setCategory] = useState<AssetCategory | 'ALL'>('ALL')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [deleteTarget, setDeleteTarget] = useState<Asset | null>(null)
  const [previewAsset, setPreviewAsset] = useState<Asset | null>(null)
  // LIB-02：素材编辑（改名 / 改分类 / 改标签）
  const [editTarget, setEditTarget] = useState<Asset | null>(null)
  const [editName, setEditName] = useState('')
  const [editCategory, setEditCategory] = useState<AssetCategory>('OTHER')
  const [editTags, setEditTags] = useState('')

  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350)
    return () => clearTimeout(t)
  }, [searchInput])

  const { data: rawData, isLoading } = useQuery({
    queryKey: ['library-assets'],
    queryFn: () =>
      api<Asset[] | { items?: Asset[]; data?: Asset[]; list?: Asset[] }>(
        '/api/library/assets',
      ),
  })

  const allAssets: Asset[] = useMemo(() => {
    if (!rawData) return []
    if (Array.isArray(rawData)) return rawData
    return rawData.items || rawData.data || rawData.list || []
  }, [rawData])

  const filtered = useMemo(() => {
    let list = allAssets
    if (category !== 'ALL') {
      list = list.filter((a) => a.category === category)
    }
    if (!search) return list
    const q = search.toLowerCase()
    return list.filter(
      (a) =>
        (a.name || '').toLowerCase().includes(q) ||
        parseTags(a).some((t) => t.toLowerCase().includes(q)),
    )
  }, [allAssets, category, search])

  // 统计数据（基于全部素材，不受筛选影响）
  const stats = useMemo(() => {
    const total = allAssets.length
    const role = allAssets.filter((a) => a.category === 'ROLE').length
    const scene = allAssets.filter((a) => a.category === 'SCENE').length
    const prop = allAssets.filter((a) => a.category === 'PROP').length
    return { total, role, scene, prop }
  }, [allAssets])

  const updateMutation = useMutation({
    mutationFn: ({ id, name, category, tags }: { id: string; name: string; category: AssetCategory; tags: string[] }) =>
      api(`/api/library/assets/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name, category, tags }),
      }),
    onSuccess: () => {
      setEditTarget(null)
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['library-assets'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '保存失败'),
  })

  const openEdit = (asset: Asset) => {
    setEditTarget(asset)
    setEditName(asset.name || '')
    setEditCategory(asset.category || 'OTHER')
    setEditTags(parseTags(asset).join(', '))
  }

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      api(`/api/library/assets/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteTarget(null)
      setSelected(new Set())
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['library-assets'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '删除失败'),
  })

  const batchDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      // SQLite 单写锁：串行删除，避免并发写触发 database is locked
      for (const id of ids) {
        await api(`/api/library/assets/${id}`, { method: 'DELETE' })
      }
    },
    onSuccess: () => {
      setSelected(new Set())
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['library-assets'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '批量删除失败'),
  })

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleBatchDelete = async () => {
    if (selected.size === 0) return
    const ok = await feedback.confirm({
      title: '删除素材',
      message: `确认删除选中的 ${selected.size} 项素材？`,
      danger: true,
      confirmText: '删除',
    })
    if (!ok) return
    batchDeleteMutation.mutate(Array.from(selected))
  }

  return (
    <div>
      {/* ===== Count ===== */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          margin: '20px 0 4px',
          fontSize: 13,
          color: 'var(--text-secondary)',
        }}
      >
        共 <b style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{stats.total}</b> 项素材
      </div>

      {/* ===== Stats ===== */}
      {!isLoading && allAssets.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 14,
            marginTop: 12,
            marginBottom: 20,
          }}
        >
          <StatCard label="素材总数" value={stats.total} icon={<ImageIcon size={16} />} accent />
          <StatCard label="角色资产" value={stats.role} icon={<User size={16} />} />
          <StatCard label="场景资产" value={stats.scene} icon={<MapPin size={16} />} />
          <StatCard label="道具资产" value={stats.prop} icon={<Package size={16} />} />
        </motion.div>
      )}

      {/* ===== Toolbar ===== */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          marginBottom: 24,
          flexWrap: 'wrap',
        }}
      >
        {/* search */}
        <div style={{ position: 'relative', flex: '0 1 240px', minWidth: 180 }}>
          <Search
            size={15}
            color="var(--text-muted)"
            style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
          />
          <input
            className="input ws-search"
            placeholder="搜索名称或标签"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            style={{ height: 38, paddingLeft: 36, borderRadius: 9999, fontSize: 13.5 }}
          />
        </div>

        {/* category pills */}
        <div
          style={{
            display: 'flex',
            gap: 2,
            flexWrap: 'wrap',
            background: 'rgba(0,0,0,0.045)',
            borderRadius: 9999,
            padding: 3,
          }}
        >
          {ASSET_CATEGORIES.map((c) => (
            <button
              key={c.value}
              className={`cl-type-pill${category === c.value ? ' is-active' : ''}`}
              onClick={() => setCategory(c.value)}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* batch delete */}
        {selected.size > 0 && (
          <button
            className="btn btn-danger"
            onClick={handleBatchDelete}
            disabled={batchDeleteMutation.isPending}
            style={{ marginLeft: 'auto' }}
          >
            {batchDeleteMutation.isPending ? <Spinner size="sm" /> : <Trash2 size={15} />}
            批量删除 ({selected.size})
          </button>
        )}
      </div>

      {/* ===== Error ===== */}
      {errorMsg && <ErrorBanner message={errorMsg} />}

      {/* ===== Grid ===== */}
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '100px 0', color: 'var(--text-muted)' }}>
          <Spinner />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ImageIcon}
          title={search ? '没有找到匹配的素材' : '暂无素材'}
          desc={search ? '尝试调整搜索关键词' : '上传新的素材资产开始创作'}
        />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
            gap: 16,
          }}
        >
          {filtered.map((a) => {
            const thumb = getAssetThumb(a)
            const cat = a.category || 'OTHER'
            const meta = CATEGORY_META[cat] || CATEGORY_META.OTHER
            const isSelected = selected.has(a.id)
            const tags = parseTags(a)
            return (
              <div key={a.id} className={`cl-asset-card${isSelected ? ' is-selected' : ''}`}>
                {/* Thumbnail */}
                <div
                  style={{
                    position: 'relative',
                    aspectRatio: '1 / 1',
                    background: 'var(--bg-secondary)',
                    overflow: 'hidden',
                  }}
                >
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={a.name || ''}
                      className="cl-thumb"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'linear-gradient(135deg, var(--bg-hover), var(--bg-secondary))',
                      }}
                    >
                      <ImageIcon size={28} color="var(--text-muted)" />
                    </div>
                  )}

                  {/* Select checkbox */}
                  <div
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleSelect(a.id)
                    }}
                    style={{
                      position: 'absolute',
                      top: 10,
                      left: 10,
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      border: isSelected ? 'none' : '1px solid var(--border-strong)',
                      background: isSelected ? 'var(--accent)' : 'rgba(255,255,255,0.85)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backdropFilter: 'blur(8px)',
                      WebkitBackdropFilter: 'blur(8px)',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                    }}
                  >
                    {isSelected && (
                      <span style={{ color: '#fff', fontSize: 13, lineHeight: 1, fontWeight: 700 }}>✓</span>
                    )}
                  </div>

                  {/* Category tag */}
                  <div style={{ position: 'absolute', top: 10, right: 10 }}>
                    <span className="tag" style={{ background: meta.bg, color: meta.color, fontWeight: 600 }}>
                      {meta.label}
                    </span>
                  </div>
                </div>

                {/* Body */}
                <div style={{ padding: 12 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      marginBottom: 8,
                    }}
                  >
                    {a.name || '未命名'}
                  </div>
                  {tags.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
                      {tags.slice(0, 3).map((t, i) => (
                        <span
                          key={i}
                          style={{
                            fontSize: 11,
                            color: 'var(--text-muted)',
                            background: 'var(--bg-hover)',
                            padding: '2px 6px',
                            borderRadius: 'var(--radius-tag)',
                          }}
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                  <div
                    style={{
                      display: 'flex',
                      gap: 6,
                      borderTop: '1px solid var(--border-subtle)',
                      paddingTop: 10,
                    }}
                  >
                    <button
                      className="btn btn-ghost"
                      style={{ flex: 1, justifyContent: 'center', fontSize: 12 }}
                      onClick={() => setPreviewAsset(a)}
                    >
                      <Eye size={13} /> 预览
                    </button>
                    <button
                      className="btn btn-ghost"
                      style={{ flex: 1, justifyContent: 'center', fontSize: 12 }}
                      onClick={() => openEdit(a)}
                      title="改名称 / 分类 / 标签"
                    >
                      <Pencil size={13} /> 编辑
                    </button>
                    <button
                      className="btn btn-ghost"
                      style={{ flex: 1, justifyContent: 'center', fontSize: 12, color: 'var(--error)' }}
                      onClick={() => setDeleteTarget(a)}
                    >
                      <Trash2 size={13} /> 删除
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ===== Preview Modal ===== */}
      <AnimatePresence>
        {previewAsset && (
          <AppleModal
            title={previewAsset.name || '素材预览'}
            icon={Eye}
            onClose={() => setPreviewAsset(null)}
            width={720}
          >
            <AssetPreviewContent asset={previewAsset} />
          </AppleModal>
        )}
      </AnimatePresence>

      {/* ===== Edit Modal（LIB-02）===== */}
      <AnimatePresence>
        {editTarget && (
          <AppleModal
            title="编辑素材"
            icon={Pencil}
            onClose={() => setEditTarget(null)}
            width={480}
          >
            <Field label="素材名称" required>
              <input
                className="input"
                autoFocus
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="给素材起个易识别的名字"
              />
            </Field>
            <Field label="素材分类">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {ASSET_CATEGORIES.filter((c) => c.value !== 'ALL').map((c) => (
                  <button
                    key={c.value}
                    className={`cl-type-pill${editCategory === c.value ? ' is-active' : ''}`}
                    onClick={() => setEditCategory(c.value as AssetCategory)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="标签">
              <input
                className="input"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
                placeholder="多个标签用逗号分隔，如：主角, 正面, 参考图"
              />
            </Field>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
              <button className="btn btn-secondary" onClick={() => setEditTarget(null)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                disabled={updateMutation.isPending || !editName.trim()}
                onClick={() =>
                  updateMutation.mutate({
                    id: editTarget.id,
                    name: editName.trim(),
                    category: editCategory,
                    tags: editTags.split(',').map((t) => t.trim()).filter(Boolean),
                  })
                }
              >
                {updateMutation.isPending ? <Spinner size="sm" /> : <Check size={15} />}
                保存
              </button>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* ===== Delete Modal ===== */}
      <AnimatePresence>
        {deleteTarget && (
          <AppleModal
            title="删除素材"
            icon={Trash2}
            onClose={() => setDeleteTarget(null)}
            width={420}
          >
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              确认删除素材「
              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                {deleteTarget.name || '未命名'}
              </span>
              」？此操作不可撤销。
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
                marginTop: 4,
              }}
            >
              <button className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>
                取消
              </button>
              <button
                className="btn btn-danger"
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? <Spinner size="sm" /> : <Trash2 size={15} />}
                确认删除
              </button>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================ Works Tab ============================ */

function WorksTab() {
  const queryClient = useQueryClient()
  const [workType, setWorkType] = useState<WorkType | 'ALL'>('ALL')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [previewWork, setPreviewWork] = useState<Work | null>(null)
  const [renameTarget, setRenameTarget] = useState<Work | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Work | null>(null)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350)
    return () => clearTimeout(t)
  }, [searchInput])

  const { data: rawData, isLoading } = useQuery({
    queryKey: ['library-works'],
    queryFn: () =>
      api<
        Work[] | { items?: Work[]; data?: Work[]; list?: Work[]; groups?: WorksGroup[] }
      >('/api/library/works'),
  })

  const works: Work[] = useMemo(() => {
    if (!rawData) return []
    if (Array.isArray(rawData)) return rawData
    if (rawData.groups) {
      return rawData.groups.flatMap((g) => g.works)
    }
    return rawData.items || rawData.data || rawData.list || []
  }, [rawData])

  const groups: WorksGroup[] = useMemo(() => {
    const filtered = works.filter((w) => {
      if (workType !== 'ALL' && w.type !== workType) return false
      if (search) {
        const q = search.toLowerCase()
        return (
          (w.episodeName || '').toLowerCase().includes(q) ||
          (w.projectName || '').toLowerCase().includes(q)
        )
      }
      return true
    })
    const map = new Map<string, WorksGroup>()
    for (const w of filtered) {
      const pid = w.projectId || 'ungrouped'
      if (!map.has(pid)) {
        map.set(pid, {
          projectId: pid,
          projectName: w.projectName || '未分组',
          works: [],
        })
      }
      map.get(pid)!.works.push(w)
    }
    return Array.from(map.values())
  }, [works, workType, search])

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      api(`/api/library/works/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteTarget(null)
      setSelected(new Set())
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['library-works'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '删除失败'),
  })

  const batchDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      // SQLite 单写锁：串行删除，避免并发写触发 database is locked
      for (const id of ids) {
        await api(`/api/library/works/${id}`, { method: 'DELETE' })
      }
    },
    onSuccess: () => {
      setSelected(new Set())
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['library-works'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '批量删除失败'),
  })

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      api(`/api/library/works/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name }),
      }),
    onSuccess: () => {
      setRenameTarget(null)
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['library-works'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '重命名失败'),
  })

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleBatchDelete = async () => {
    if (selected.size === 0) return
    const ok = await feedback.confirm({
      title: '删除作品',
      message: `确认删除选中的 ${selected.size} 项作品？`,
      danger: true,
      confirmText: '删除',
    })
    if (!ok) return
    batchDeleteMutation.mutate(Array.from(selected))
  }

  const handleDownload = (w: Work) => {
    const url = w.fileUrl || w.url || w.thumbnail
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = w.episodeName || 'work'
    a.click()
  }

  const handleRename = () => {
    if (!renameTarget || !renameValue.trim()) return
    renameMutation.mutate({ id: renameTarget.id, name: renameValue.trim() })
  }

  return (
    <div>
      {/* ===== Count ===== */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          margin: '20px 0 4px',
          fontSize: 13,
          color: 'var(--text-secondary)',
        }}
      >
        共 <b style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{works.length}</b> 项作品
        <span style={{ color: 'var(--text-muted)' }}>·</span>
        来自 {new Set(works.map((w) => w.projectId || 'ungrouped')).size} 个项目
      </div>

      {/* ===== Toolbar ===== */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          marginTop: 12,
          marginBottom: 24,
          flexWrap: 'wrap',
        }}
      >
        {/* search */}
        <div style={{ position: 'relative', flex: '0 1 240px', minWidth: 180 }}>
          <Search
            size={15}
            color="var(--text-muted)"
            style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
          />
          <input
            className="input ws-search"
            placeholder="搜索名称或标签"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            style={{ height: 38, paddingLeft: 36, borderRadius: 9999, fontSize: 13.5 }}
          />
        </div>

        {/* type pills */}
        <div
          style={{
            display: 'flex',
            gap: 2,
            flexWrap: 'wrap',
            background: 'rgba(0,0,0,0.045)',
            borderRadius: 9999,
            padding: 3,
          }}
        >
          {WORK_TYPES.map((t) => (
            <button
              key={t.value}
              className={`cl-type-pill${workType === t.value ? ' is-active' : ''}`}
              onClick={() => setWorkType(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* batch delete */}
        {selected.size > 0 && (
          <button
            className="btn btn-danger"
            onClick={handleBatchDelete}
            disabled={batchDeleteMutation.isPending}
            style={{ marginLeft: 'auto' }}
          >
            {batchDeleteMutation.isPending ? <Spinner size="sm" /> : <Trash2 size={15} />}
            批量删除 ({selected.size})
          </button>
        )}
      </div>

      {/* ===== Error ===== */}
      {errorMsg && <ErrorBanner message={errorMsg} />}

      {/* ===== Content ===== */}
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '100px 0', color: 'var(--text-muted)' }}>
          <Spinner />
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Film}
          title={search ? '没有找到匹配的作品' : '暂无作品成品'}
          desc={search ? '尝试调整搜索关键词' : '工作台完成的作品会显示在这里'}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {groups.map((g) => (
            <div key={g.projectId}>
              {/* Group header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 12,
                  paddingBottom: 8,
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <FolderOpen size={16} color="var(--accent)" />
                <span style={{ fontSize: 15, fontWeight: 600 }}>{g.projectName}</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {g.works.length} 项
                </span>
              </div>
              {/* Cards grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                  gap: 16,
                }}
              >
                {g.works.map((w) => {
                  const thumb = getWorkThumb(w)
                  const isVideo = w.type === 'VIDEO'
                  const isSelected = selected.has(w.id)
                  const shotNo = getShotNo(w)
                  return (
                    <div key={w.id} className={`lib-work-card${isSelected ? ' is-selected' : ''}`}>
                      <div
                        style={{
                          position: 'relative',
                          aspectRatio: '16 / 9',
                          background: 'var(--bg-secondary)',
                          overflow: 'hidden',
                        }}
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={w.episodeName || ''}
                            className="cl-work-thumb"
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '100%',
                              height: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: 'linear-gradient(135deg, var(--bg-hover), var(--bg-secondary))',
                            }}
                          >
                            {isVideo ? (
                              <Video size={24} color="var(--text-muted)" />
                            ) : (
                              <ImageIcon size={24} color="var(--text-muted)" />
                            )}
                          </div>
                        )}
                        {/* Select */}
                        <div
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleSelect(w.id)
                          }}
                          style={{
                            position: 'absolute',
                            top: 10,
                            left: 10,
                            width: 22,
                            height: 22,
                            borderRadius: 6,
                            border: isSelected ? 'none' : '1px solid var(--border-strong)',
                            background: isSelected ? 'var(--accent)' : 'rgba(255,255,255,0.85)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            backdropFilter: 'blur(8px)',
                            WebkitBackdropFilter: 'blur(8px)',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                          }}
                        >
                          {isSelected && (
                            <span style={{ color: '#fff', fontSize: 13, lineHeight: 1, fontWeight: 700 }}>✓</span>
                          )}
                        </div>
                        {/* Type tag */}
                        <div style={{ position: 'absolute', top: 10, right: 10 }}>
                          <span
                            className="tag"
                            style={{
                              background: isVideo ? 'var(--info-light)' : 'var(--success-light)',
                              color: isVideo ? 'var(--info)' : 'var(--success)',
                              fontWeight: 600,
                            }}
                          >
                            {isVideo ? '视频' : '图片'}
                          </span>
                        </div>
                      </div>
                      <div style={{ padding: 12 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            marginBottom: 4,
                          }}
                        >
                          {w.episodeName || '未命名画布'}
                        </div>
                        {shotNo != null && (
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
                            分镜 #{shotNo}
                          </div>
                        )}
                        <div
                          style={{
                            display: 'flex',
                            gap: 6,
                            borderTop: '1px solid var(--border-subtle)',
                            paddingTop: 10,
                          }}
                        >
                          <button
                            className="btn btn-ghost"
                            style={{ flex: 1, justifyContent: 'center', fontSize: 12 }}
                            onClick={() => setPreviewWork(w)}
                          >
                            <Eye size={13} /> 预览
                          </button>
                          <button
                            className="btn btn-ghost"
                            style={{ flex: 1, justifyContent: 'center', fontSize: 12 }}
                            onClick={() => handleDownload(w)}
                          >
                            <Download size={13} /> 下载
                          </button>
                        </div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                          <button
                            className="btn btn-ghost"
                            style={{ flex: 1, justifyContent: 'center', fontSize: 12 }}
                            onClick={() => {
                              setRenameTarget(w)
                              setRenameValue(w.episodeName || '')
                            }}
                          >
                            <Pencil size={13} /> 重命名
                          </button>
                          <button
                            className="btn btn-ghost"
                            style={{ flex: 1, justifyContent: 'center', fontSize: 12, color: 'var(--error)' }}
                            onClick={() => setDeleteTarget(w)}
                          >
                            <Trash2 size={13} /> 删除
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ===== Preview Modal ===== */}
      <AnimatePresence>
        {previewWork && (
          <AppleModal
            title={previewWork.episodeName || '作品预览'}
            icon={Eye}
            onClose={() => setPreviewWork(null)}
            width={720}
          >
            <WorkPreviewContent work={previewWork} />
          </AppleModal>
        )}
      </AnimatePresence>

      {/* ===== Rename Modal ===== */}
      <AnimatePresence>
        {renameTarget && (
          <AppleModal
            title="重命名作品"
            icon={Pencil}
            onClose={() => setRenameTarget(null)}
            width={420}
          >
            <input
              className="input"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="输入新名称"
              autoFocus
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
                marginTop: 4,
              }}
            >
              <button className="btn btn-secondary" onClick={() => setRenameTarget(null)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                onClick={handleRename}
                disabled={!renameValue.trim() || renameMutation.isPending}
              >
                {renameMutation.isPending ? <Spinner size="sm" /> : <Pencil size={15} />}
                确认
              </button>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* ===== Delete Modal ===== */}
      <AnimatePresence>
        {deleteTarget && (
          <AppleModal
            title="删除作品"
            icon={Trash2}
            onClose={() => setDeleteTarget(null)}
            width={420}
          >
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              确认删除作品「
              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                {deleteTarget.episodeName || '未命名'}
              </span>
              」？此操作不可撤销。
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
                marginTop: 4,
              }}
            >
              <button className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>
                取消
              </button>
              <button
                className="btn btn-danger"
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? <Spinner size="sm" /> : <Trash2 size={15} />}
                确认删除
              </button>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================ Sub Components ============================ */

function StatCard({
  label,
  value,
  icon,
  accent,
}: {
  label: string
  value: number
  icon?: React.ReactNode
  accent?: boolean
}) {
  return (
    <div className="cl-stat-card">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 10,
        }}
      >
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: accent ? 'var(--accent-light)' : 'var(--bg-hover)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: accent ? 'var(--accent)' : 'var(--text-secondary)',
          }}
        >
          {icon}
        </div>
        <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>
          {label}
        </span>
      </div>
      <div
        style={{
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          fontFamily: 'var(--font-mono)',
          color: 'var(--text-primary)',
        }}
      >
        {value.toLocaleString()}
      </div>
    </div>
  )
}

function AssetPreviewContent({ asset }: { asset: Asset }) {
  const thumb = getAssetThumb(asset)
  const cat = asset.category || 'OTHER'
  const meta = CATEGORY_META[cat] || CATEGORY_META.OTHER
  const tags = parseTags(asset)

  return (
    <div>
      {/* Meta */}
      <div
        style={{
          display: 'flex',
          gap: 16,
          marginBottom: 16,
          flexWrap: 'wrap',
          fontSize: 13,
        }}
      >
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>名称</div>
          <span style={{ fontWeight: 600 }}>{asset.name || '未命名'}</span>
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>分类</div>
          <span className="tag" style={{ background: meta.bg, color: meta.color, fontWeight: 600 }}>
            {meta.label}
          </span>
        </div>
      </div>

      {/* Preview */}
      {thumb ? (
        <img
          src={thumb}
          alt={asset.name || ''}
          style={{
            width: '100%',
            maxHeight: '60vh',
            objectFit: 'contain',
            borderRadius: 'var(--radius-card)',
            background: 'var(--bg-secondary)',
          }}
        />
      ) : (
        <div
          style={{
            padding: '60px 0',
            textAlign: 'center',
            color: 'var(--text-muted)',
            background: 'var(--bg-secondary)',
            borderRadius: 'var(--radius-card)',
          }}
        >
          <ImageIcon size={32} style={{ opacity: 0.4, marginBottom: 8 }} />
          <div style={{ fontSize: 13 }}>暂无缩略图</div>
        </div>
      )}

      {/* Tags */}
      {tags.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6 }}>标签</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {tags.map((t, i) => (
              <span
                key={i}
                style={{
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  background: 'var(--bg-hover)',
                  padding: '3px 8px',
                  borderRadius: 'var(--radius-tag)',
                }}
              >
                #{t}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function WorkPreviewContent({ work }: { work: Work }) {
  const thumb = getWorkThumb(work)
  const isVideo = work.type === 'VIDEO'
  const shotNo = getShotNo(work)

  return (
    <div>
      {/* Meta */}
      <div
        style={{
          display: 'flex',
          gap: 16,
          marginBottom: 16,
          flexWrap: 'wrap',
          fontSize: 13,
        }}
      >
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>名称</div>
          <span style={{ fontWeight: 600 }}>{work.episodeName || '未命名画布'}</span>
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>项目</div>
          <span>{work.projectName || '—'}</span>
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>类型</div>
          <span style={{ fontWeight: 600 }}>{isVideo ? '视频' : '图片'}</span>
        </div>
        {shotNo != null && (
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>分镜号</div>
            <span style={{ fontFamily: 'var(--font-mono)' }}>#{shotNo}</span>
          </div>
        )}
      </div>

      {/* Preview */}
      {isVideo ? (
        <video
          src={work.fileUrl || work.url}
          controls
          style={{ maxWidth: '100%', maxHeight: '60vh', borderRadius: 'var(--radius-card)', display: 'block' }}
        />
      ) : thumb ? (
        <img
          src={thumb}
          alt={work.episodeName || ''}
          style={{
            maxWidth: '100%',
            maxHeight: '60vh',
            borderRadius: 'var(--radius-card)',
            display: 'block',
          }}
        />
      ) : (
        <div
          style={{
            padding: '60px 0',
            textAlign: 'center',
            color: 'var(--text-muted)',
            background: 'var(--bg-secondary)',
            borderRadius: 'var(--radius-card)',
          }}
        >
          <ImageIcon size={32} style={{ opacity: 0.4, marginBottom: 8 }} />
          <div style={{ fontSize: 13 }}>暂无预览内容</div>
        </div>
      )}
    </div>
  )
}