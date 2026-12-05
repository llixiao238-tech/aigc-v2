/* ============================ 内容导入选择器（Phase 4） ============================ */
/* 三维筛选：层级（用户 / 项目 / 分镜）× 形式（图片 / 视频 / 音频 / 文本）× 类型（素材 / 产出）。
   单选 = 填充节点内容；多选 = 批量导入（组右键「导入到组」/ 空白「添加内容」/ 分镜「绑定素材」）。
   分镜素材 = 当前分镜已绑定的素材（shot_asset_snapshot 投影）；分镜产出 = 当前分镜的产出。 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Loader2, FolderInput, Upload, FileAudio, FileText, Check } from 'lucide-react'

import { api, uploadFile } from '../../api/client'

/** 选中项：媒体（fileRef）或文本（excerpt = 正文） */
export type PickedItem = {
  name: string
  kind: 'image' | 'video' | 'audio' | 'text'
  /** 媒体文件引用（文本为空） */
  fileRef?: string
  /** 文本正文（文本节点为空） */
  text?: string
  /** 来源标记（层级 + 类型） */
  source: '本地上传' | '用户素材' | '项目素材' | '分镜素材' | '项目产出' | '分镜产出'
  /** 素材来源的资产 ID（用于绑定到分镜） */
  assetId?: number
  /** 主体设定 ID（主体图没有资产行，绑定时按设定导入） */
  settingId?: number
}

type CanvasContentPickerProps = {
  open: boolean
  /** 过滤类型（any = 全部可选） */
  accept: 'image' | 'video' | 'audio' | 'text' | 'any'
  /** 多选模式（导入到组 / 批量添加） */
  multiple?: boolean
  projectId?: number
  /** 当前分镜（用于分镜级素材/产出） */
  shotId?: number
  /** 仅展示素材（绑定到分镜时使用，隐藏产出与本地导入） */
  assetOnly?: boolean
  title?: string
  onClose: () => void
  onPick: (items: PickedItem[]) => void
}

type SourceKey = 'subject' | 'shot' | 'local'
type SubjectScope = 'user' | 'project'
type SubjectCat = 'ROLE' | 'SCENE' | 'PROP'
type FormKey = 'image' | 'video' | 'audio' | 'text'
type KindKey = 'asset' | 'output'

type MediaAsset = { id: number; name: string; fileRef?: string; contentType?: string; category?: string }
/** 项目主体（设定）：主图 / 三视图 / 参考图都在 Setting 上，不在项目素材表里 */
type SubjectSetting = {
  id: number
  name: string
  category?: string
  fileRef?: string | null
  threeViewRefs?: string | null
  refImageRefs?: string | null
}
type CanvasContentItem = { nodeId?: string; nodeTitle?: string; type: 'image' | 'video' | 'text'; fileRef?: string; excerpt?: string; canvasTitle?: string }
type ShotOutput = { id: number; shotId?: number; type: 'FRAME' | 'VIDEO'; fileRef: string; name?: string | null; status?: string }

const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i
const VIDEO_EXT = /\.(mp4|webm|mov|mkv)$/i
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|flac|ogg)$/i

function assetKindOf(asset: { fileRef?: string; contentType?: string }): FormKey | 'other' {
  const contentType = asset.contentType || ''
  if (contentType.startsWith('image/')) return 'image'
  if (contentType.startsWith('video/')) return 'video'
  if (contentType.startsWith('audio/')) return 'audio'
  if (!contentType && IMAGE_EXT.test(asset.fileRef || '')) return 'image'
  if (!contentType && VIDEO_EXT.test(asset.fileRef || '')) return 'video'
  if (!contentType && AUDIO_EXT.test(asset.fileRef || '')) return 'audio'
  return 'other'
}

const ACCEPT_LABEL: Record<string, string> = { image: '图片', video: '视频', audio: '音频', text: '文本', any: '内容' }
const FORM_LABEL: Record<FormKey, string> = { image: '图片', video: '视频', audio: '音频', text: '文本' }

/** 三维筛选中的一行（层级 / 形式 / 类型），单行排列，分组之间带分隔线 */
function FilterRow({
  label,
  options,
  value,
  onChange,
  divider,
}: {
  label: string
  options: { value: string; label: string; disabled?: boolean; title?: string }[]
  value: string
  onChange: (value: string) => void
  /** 与前一组之间显示竖向分隔线 */
  divider?: boolean
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexShrink: 0,
        ...(divider ? { borderLeft: '1px solid var(--border-subtle)', paddingLeft: 14 } : null),
      }}
    >
      <span style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 0.4 }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 2, padding: 2, borderRadius: 9, background: 'var(--bg-hover)' }}>
        {options.map((option) => {
          const active = value === option.value
          return (
            <button
              key={option.value}
              type="button"
              disabled={option.disabled}
              title={option.title}
              style={{
                padding: '3px 10px',
                borderRadius: 7,
                border: 'none',
                background: active ? 'var(--bg-card)' : 'transparent',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                cursor: option.disabled ? 'not-allowed' : 'pointer',
                fontSize: 11.5,
                fontWeight: active ? 600 : 500,
                opacity: option.disabled ? 0.4 : 1,
                boxShadow: active ? 'var(--shadow-card, 0 1px 2px rgba(0,0,0,0.12))' : 'none',
                transition: 'background 0.15s ease, color 0.15s ease',
                whiteSpace: 'nowrap',
              }}
              onClick={() => onChange(option.value)}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function CanvasContentPicker({ open, accept, multiple, projectId, shotId, assetOnly, title, onClose, onPick }: CanvasContentPickerProps) {
  const [source, setSource] = useState<SourceKey>('subject')
  const [subjectScope, setSubjectScope] = useState<SubjectScope>('project')
  const [subjectCat, setSubjectCat] = useState<SubjectCat>('ROLE')
  const [form, setForm] = useState<FormKey>('image')
  const [kind, setKind] = useState<KindKey>('asset')
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [libraryAssets, setLibraryAssets] = useState<MediaAsset[]>([])
  const [projectAssets, setProjectAssets] = useState<MediaAsset[]>([])
  const [subjectSettings, setSubjectSettings] = useState<SubjectSetting[]>([])
  const [episodeAssets, setEpisodeAssets] = useState<MediaAsset[]>([])
  const [canvasContents, setCanvasContents] = useState<CanvasContentItem[]>([])
  const [shotOutputs, setShotOutputs] = useState<ShotOutput[]>([])
  const [keyword, setKeyword] = useState('')
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set())
  const fileInputRef = useRef<HTMLInputElement>(null)

  /** 形式维度：绑定分镜只接受图片/视频；目标类型固定时只显示该形式；any 时展示全部可用形式 */
  const formOptions = useMemo<FormKey[]>(() => {
    if (assetOnly) return ['image', 'video']
    if (accept === 'any') return ['image', 'video', 'audio', 'text']
    return [accept]
  }, [accept, assetOnly])

  useEffect(() => {
    if (!open) return
    setCheckedKeys(new Set())
    setError(null)
    setKeyword('')
    setLoading(true)
    setDragging(false)
    // 默认：有分镜看分集素材，否则看项目主体；类型默认素材；绑定分镜仅图片/视频
    setSource(shotId ? 'shot' : accept === 'image' || accept === 'any' ? 'subject' : 'shot')
    setSubjectScope(projectId ? 'project' : 'user')
    setSubjectCat('ROLE')
    setKind('asset')
    setForm(assetOnly ? 'image' : accept === 'any' ? 'image' : accept)

    void (async () => {
      try {
        const [libraryRes, assetsRes, settingsRes, contentsRes, outputsRes] = await Promise.all([
          api<{ items?: MediaAsset[] } | MediaAsset[]>('/api/library/assets').catch(() => null),
          projectId ? api<MediaAsset[]>(`/api/workshop/projects/${projectId}/assets`).catch(() => null) : Promise.resolve(null),
          projectId
            ? api<SubjectSetting[]>(`/api/workshop/projects/${projectId}/settings`).catch(() => null)
            : Promise.resolve(null),
          projectId ? api<CanvasContentItem[]>(`/api/workshop/projects/${projectId}/canvas-contents`).catch(() => null) : Promise.resolve(null),
          shotId ? api<ShotOutput[]>(`/api/workshop/shots/${shotId}/outputs`).catch(() => null) : Promise.resolve(null),
        ])
        setLibraryAssets(Array.isArray(libraryRes) ? libraryRes : libraryRes?.items || [])
        setProjectAssets(Array.isArray(assetsRes) ? assetsRes : [])
        setSubjectSettings(Array.isArray(settingsRes) ? settingsRes : [])
        setCanvasContents(Array.isArray(contentsRes) ? contentsRes : [])
        setShotOutputs(Array.isArray(outputsRes) ? outputsRes : [])

        /* 分镜素材：本分镜已绑定的素材（shot_asset_snapshot 投影） */
        let shotAssetList: MediaAsset[] = []
        if (shotId) {
          const idGroups = await api<Record<string, number[]>>(`/api/workshop/shots/${shotId}/asset-ids`).catch(
            () => ({}) as Record<string, number[]>,
          )
          const assetIds = Array.from(new Set(Object.values(idGroups).flat()))
          if (assetIds.length) {
            const details = await Promise.all(
              assetIds.map((id) => api<MediaAsset>(`/api/workshop/assets/${id}`).catch(() => null)),
            )
            shotAssetList = details.filter((asset): asset is MediaAsset => Boolean(asset))
          }
        }
        setEpisodeAssets(shotAssetList)
      } catch (err: any) {
        setError(err?.message || '加载素材库失败')
      } finally {
        setLoading(false)
      }
    })()
  }, [open, projectId, shotId, accept, assetOnly])

  /* 按「来源 + 二级筛选」过滤出可选条目 */
  const items = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    type Row = {
      key: string
      kind: PickedItem['kind']
      name: string
      fileRef?: string
      text?: string
      source: PickedItem['source']
      badge?: string | null
      assetId?: number
      settingId?: number
    }
    const mapAssets = (assets: MediaAsset[], prefix: string, source: PickedItem['source']): Row[] =>
      assets.map((asset) => ({
        key: `${prefix}-${asset.id}`,
        kind: (assetKindOf(asset) === 'other' ? 'other' : assetKindOf(asset)) as PickedItem['kind'],
        name: asset.name,
        fileRef: asset.fileRef,
        text: undefined,
        source,
        badge: asset.category || null,
        assetId: asset.id,
      }))

    /** 项目主体（设定）里的图：主图 / 三视图 / 参考图，与项目素材同层展示 */
    const mapSubjects = (settings: SubjectSetting[], existingRefs: Set<string>): Row[] => {
      const result: Row[] = []
      settings.forEach((setting) => {
        const images: { ref: string; label: string }[] = []
        if (setting.fileRef) images.push({ ref: setting.fileRef, label: '主图' })
        try {
          const views = JSON.parse(setting.threeViewRefs || '{}') as Record<string, unknown>
          Object.entries(views || {}).forEach(([k, v]) => {
            if (typeof v === 'string' && v) images.push({ ref: v, label: `三视图·${k}` })
          })
        } catch {
          /* 忽略损坏的 JSON */
        }
        try {
          const refs = JSON.parse(setting.refImageRefs || '[]')
          if (Array.isArray(refs)) {
            refs.forEach((v, i) => {
              if (typeof v === 'string' && v) images.push({ ref: v, label: `参考图 ${i + 1}` })
            })
          }
        } catch {
          /* 忽略损坏的 JSON */
        }
        images.forEach((img, idx) => {
          if (existingRefs.has(img.ref)) return
          existingRefs.add(img.ref)
          result.push({
            key: `st-${setting.id}-${idx}`,
            kind: 'image',
            name: `${setting.name} · ${img.label}`,
            fileRef: img.ref,
            source: '项目素材',
            badge: '主体',
            settingId: setting.id,
          })
        })
      })
      return result
    }

    let rows: Row[] = []
    if (source === 'local') return rows

    /** 主体分类匹配（角色 / 场景 / 道具） */
    const inCat = (raw?: string) => (raw || '').toUpperCase() === subjectCat

    if (source === 'subject') {
      const isSubjectImage = (asset: MediaAsset) => inCat(asset.category) && assetKindOf(asset) === 'image'
      if (subjectScope === 'user') {
        rows = mapAssets(libraryAssets.filter(isSubjectImage), 'lib', '用户素材')
      } else {
        rows = mapAssets(projectAssets.filter(isSubjectImage), 'pa', '项目素材')
        const seenRefs = new Set(projectAssets.map((a) => a.fileRef).filter((ref): ref is string => Boolean(ref)))
        rows = rows.concat(mapSubjects(subjectSettings.filter((setting) => inCat(setting.category)), seenRefs))
      }
      return rows.filter((row) => !kw || row.name.toLowerCase().includes(kw))
    }

    if (kind === 'asset') {
      rows = shotId ? mapAssets(episodeAssets, 'sa', '分镜素材') : mapAssets(projectAssets, 'pa', '项目素材')
    } else if (shotId) {
      rows = shotOutputs.map((output) => ({
        key: `so-${output.id}`,
        kind: output.type === 'VIDEO' ? ('video' as const) : ('image' as const),
        name: output.name || `产出 #${output.id}`,
        fileRef: output.fileRef,
        text: undefined,
        source: '分镜产出' as const,
        badge: null,
      }))
    } else {
      rows = canvasContents.map((item) => ({
        key: `cc-${item.canvasTitle}-${item.nodeId || item.fileRef || ''}`,
        kind: item.type,
        name: item.nodeTitle || '未命名',
        fileRef: item.fileRef,
        text: item.type === 'text' ? item.excerpt : undefined,
        source: '项目产出' as const,
        badge: item.canvasTitle || null,
      }))
    }
    return rows
      .filter((row) => row.kind === form)
      .filter((row) => !kw || row.name.toLowerCase().includes(kw) || (row.text || '').toLowerCase().includes(kw))
  }, [source, subjectScope, subjectCat, kind, form, keyword, libraryAssets, projectAssets, subjectSettings, episodeAssets, canvasContents, shotOutputs])

  if (!open) return null

  const pickedItems = items.filter((item) => checkedKeys.has(item.key))

  const toggle = (key: string) => {
    setCheckedKeys((prev) => {
      const next = new Set(multiple ? prev : [])
      if (prev.has(key) && multiple) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const confirm = () => {
    if (!pickedItems.length) return
    onPick(
      pickedItems.map(({ name, kind, fileRef, text, source, assetId, settingId }) => ({
        name,
        kind: kind as PickedItem['kind'],
        fileRef,
        text,
        source,
        assetId,
        settingId,
      })),
    )
    onClose()
  }

  /* 本地上传：直接上传换 fileRef 后回调（N53：不建 Output 行） */
  const handleLocalFiles = async (files: File[]) => {
    if (!files.length) return
    setUploading(true)
    setError(null)
    try {
      const picked: PickedItem[] = []
      for (const file of files) {
        const isImage = file.type.startsWith('image/') || IMAGE_EXT.test(file.name)
        const isVideo = file.type.startsWith('video/') || VIDEO_EXT.test(file.name)
        const isAudio = file.type.startsWith('audio/') || AUDIO_EXT.test(file.name)
        if (!isImage && !isVideo && !isAudio) continue
        if (accept !== 'any' && ((accept === 'image' && !isImage) || (accept === 'video' && !isVideo) || (accept === 'audio' && !isAudio))) continue
        const res = await uploadFile('/api/workshop/canvas/upload', file)
        if (res?.fileRef) {
          picked.push({ name: file.name, kind: isImage ? 'image' : isVideo ? 'video' : 'audio', fileRef: String(res.fileRef), source: '本地上传' })
        }
      }
      if (picked.length) {
        onPick(picked)
        onClose()
      } else {
        setError('没有可导入的文件（仅支持图片/视频/音频）')
      }
    } catch (err: any) {
      setError(err?.message || '上传失败')
    } finally {
      setUploading(false)
    }
  }

  const CAT_LABEL: Record<SubjectCat, string> = { ROLE: '角色', SCENE: '场景', PROP: '道具' }

  const emptyHint =
    source === 'subject'
      ? subjectScope === 'user'
        ? `资产库暂无${CAT_LABEL[subjectCat]}类主体素材`
        : `项目暂无${CAT_LABEL[subjectCat]}类主体素材（在项目 Home 的主体管理上传或生成）`
      : kind === 'asset'
        ? shotId
          ? `本分镜暂无${FORM_LABEL[form]}素材（在 3D 导演台保存到分镜，或从素材库绑定）`
          : `项目暂无${FORM_LABEL[form]}素材（在项目 Home 的主体管理上传或生成）`
        : shotId
          ? `本分镜暂无${FORM_LABEL[form]}产出（先生成本镜）`
          : `项目画布暂无${FORM_LABEL[form]}产出（先从分镜列表或画布生成）`

  const sourceTabs: { value: SourceKey; label: string }[] = [
    ...(accept === 'image' || accept === 'any' ? [{ value: 'subject' as const, label: '主体' }] : []),
    { value: 'shot', label: '分集素材' },
    ...(accept !== 'text' && !assetOnly ? [{ value: 'local' as const, label: '本地文件' }] : []),
  ]
  const subjectScopeOptions = [
    { value: 'user', label: '用户' },
    { value: 'project', label: '项目', disabled: !projectId, title: projectId ? '本项目主体' : '未指定项目' },
  ]
  const subjectCatOptions = (Object.keys(CAT_LABEL) as SubjectCat[]).map((key) => ({ value: key, label: CAT_LABEL[key] }))
  const kindOptions = [
    { value: 'asset', label: '素材' },
    { value: 'output', label: '产出', title: '生成得到的产出' },
  ]

  return (
    <div
      data-canvas-no-zoom
      style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.55)' }}
      onClick={onClose}
    >
      <div
        style={{
          width: 760,
          maxWidth: 'calc(100vw - 64px)',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 'var(--radius-card, 12px)',
          border: '1px solid var(--border-default)',
          background: 'var(--bg-elevated)',
          boxShadow: '0 24px 80px rgba(0,0,0,.45)',
          overflow: 'hidden',
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {/* 头部：标题 + 提示 + 搜索 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--border-default)', background: 'var(--bg-elevated)' }}>
          <FolderInput size={16} style={{ color: 'var(--accent)' }} />
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{title || (multiple ? `添加${ACCEPT_LABEL[accept]}内容` : `导入${ACCEPT_LABEL[accept]}内容到节点`)}</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{assetOnly ? '仅图片 / 视频，可多选' : multiple ? '可多选' : ''}</span>
          {source !== 'local' && (
            <input
              value={keyword}
              placeholder="搜索名称…"
              style={{ width: 160, height: 30, marginLeft: 'auto', padding: '0 10px', border: '1px solid var(--border-subtle)', borderRadius: 8, background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: 12, outline: 'none' }}
              onChange={(event) => setKeyword(event.target.value)}
            />
          )}
          <button type="button" style={{ ...closeBtn, marginLeft: source === 'local' ? 'auto' : 0 }} onClick={onClose}>
            <X size={15} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,audio/*"
            style={{ display: 'none' }}
            onChange={(event) => {
              const files = Array.from(event.target.files || [])
              event.target.value = ''
              if (files.length) void handleLocalFiles(files)
            }}
          />
        </div>

        {/* 一级来源：主体 / 分集素材 / 本地文件 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: '8px 16px 0',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-elevated)',
            overflowX: 'auto',
          }}
        >
          {sourceTabs.map((tab) => {
            const active = tab.value === source
            return (
              <button
                key={tab.value}
                type="button"
                style={{
                  padding: '6px 14px',
                  border: 'none',
                  background: 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  fontSize: 13,
                  fontWeight: active ? 650 : 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  position: 'relative',
                }}
                onClick={() => {
                  setSource(tab.value)
                  setCheckedKeys(new Set())
                }}
              >
                {tab.label}
                {active && <span style={{ position: 'absolute', left: 12, right: 12, bottom: -1, height: 2, borderRadius: 2, background: 'var(--accent)' }} />}
              </button>
            )
          })}
        </div>

        {/* 二级筛选 */}
        {source !== 'local' && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '9px 16px',
              borderBottom: '1px solid var(--border-subtle)',
              background: 'var(--bg-elevated)',
              overflowX: 'auto',
            }}
          >
            {source === 'subject' ? (
              <>
                <FilterRow label="来源" options={subjectScopeOptions} value={subjectScope} onChange={(value) => { setSubjectScope(value as SubjectScope); setCheckedKeys(new Set()) }} />
                <FilterRow divider label="分类" options={subjectCatOptions} value={subjectCat} onChange={(value) => { setSubjectCat(value as SubjectCat); setCheckedKeys(new Set()) }} />
              </>
            ) : (
              <>
                <FilterRow label="形式" options={formOptions.map((value) => ({ value, label: FORM_LABEL[value] }))} value={form} onChange={(value) => { setForm(value as FormKey); setCheckedKeys(new Set()) }} />
                {!assetOnly && (
                  <FilterRow divider label="类型" options={kindOptions} value={kind} onChange={(value) => { setKind(value as KindKey); setCheckedKeys(new Set()) }} />
                )}
              </>
            )}
          </div>
        )}

        {/* 网格 */}
        <div style={{ flex: 1, minHeight: 200, overflowY: 'auto', padding: 16, background: 'var(--bg-elevated)' }}>
          {source === 'local' ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  fileInputRef.current?.click()
                }
              }}
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                const files = Array.from(event.dataTransfer.files || [])
                if (files.length) void handleLocalFiles(files)
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                minHeight: 260,
                borderRadius: 'var(--radius-card, 12px)',
                border: `1.5px dashed ${dragging ? 'var(--accent)' : 'var(--border-strong)'}`,
                background: dragging ? 'color-mix(in srgb, var(--accent) 10%, transparent)' : 'transparent',
                color: 'var(--text-muted)',
                cursor: uploading ? 'wait' : 'pointer',
                transition: 'border-color 0.15s ease, background 0.15s ease',
              }}
            >
              {uploading ? (
                <Loader2 size={26} style={{ animation: 'canvas-spin 0.8s linear infinite', color: 'var(--accent)' }} />
              ) : (
                <Upload size={26} style={{ color: dragging ? 'var(--accent)' : 'var(--text-secondary)' }} />
              )}
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                {uploading ? '正在导入…' : '拖拽文件到这里，或点击选择'}
              </span>
              <span style={{ fontSize: 11.5 }}>支持图片 / 视频 / 音频，选择后立即导入</span>
              {error && <span style={{ fontSize: 11.5, color: '#f87171' }}>{error}</span>}
            </div>
          ) : (
            <>
          {loading && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '48px 0', color: 'var(--text-muted)', fontSize: 12 }}>
              <Loader2 size={16} style={{ animation: 'canvas-spin 0.8s linear infinite' }} />
              加载素材…
            </div>
          )}
          {error && <div style={{ padding: '32px 0', textAlign: 'center', fontSize: 12, color: '#f87171' }}>{error}</div>}
          {!loading && !error && items.length === 0 && (
            <div style={{ padding: '32px 12px', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>{emptyHint}</div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
            {items.map((item) => {
              const active = checkedKeys.has(item.key)
              return (
                <button
                  key={item.key}
                  type="button"
                  title={item.name}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    borderRadius: 'var(--radius-btn)',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    padding: 0,
                    border: active ? '2px solid var(--accent)' : '1px solid var(--border-strong)',
                    background: 'var(--bg-card)',
                    textAlign: 'left',
                    transition: 'var(--transition)',
                  }}
                  onClick={() => toggle(item.key)}
                >
                  <div style={{ position: 'relative', width: '100%', aspectRatio: '1 / 1', overflow: 'hidden', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {item.kind === 'image' ? (
                      <img src={`/api/files/${item.fileRef}`} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} draggable={false} />
                    ) : item.kind === 'video' ? (
                      <video src={`/api/files/${item.fileRef}`} preload="metadata" muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : item.kind === 'audio' ? (
                      <div style={{ width: '100%', height: '100%', background: 'var(--bg-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <FileAudio size={22} style={{ opacity: 0.5 }} />
                      </div>
                    ) : (
                      <div style={{ width: '100%', height: '100%', background: 'var(--bg-hover)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8 }}>
                        <FileText size={22} style={{ opacity: 0.5 }} />
                        <span style={{ fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.4, textAlign: 'center', overflow: 'hidden', maxHeight: 42 }}>{item.text || ''}</span>
                      </div>
                    )}
                    <span
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        background: active ? 'var(--accent)' : 'rgba(30,30,36,0.6)',
                        border: active ? 'none' : '1px solid rgba(255,255,255,0.15)',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backdropFilter: 'blur(4px)',
                        transition: 'all 0.15s',
                      }}
                    >
                      {active && <Check size={10} />}
                    </span>
                  </div>
                  <div style={{ padding: '4px 6px', fontSize: 11, color: 'var(--text-secondary)', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.3 }}>{item.name}</div>
                  {item.badge ? <div style={{ padding: '0 6px 5px', fontSize: 10, color: 'var(--text-muted)', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>来自「{item.badge}」</div> : null}
                </button>
              )
            })}
          </div>
            </>
          )}
        </div>

        {/* 底部：已选统计 + 取消 / 确认（本地文件为即选即导入，不展示） */}
        {source !== 'local' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderTop: '1px solid var(--border-default)', background: 'var(--bg-elevated)' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {multiple
              ? pickedItems.length
                ? `已选 ${pickedItems.length} 项`
                : assetOnly
                  ? '选择要绑定到本镜的素材（可多选）'
                  : '选择要导入的内容（可多选）'
              : pickedItems.length === 1
                ? `已选：${pickedItems[0].name}`
                : '选择一项内容'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!pickedItems.length}
              style={{ gap: 6, opacity: pickedItems.length ? 1 : 0.6 }}
              onClick={confirm}
            >
              {assetOnly ? (multiple ? '绑定到本镜' : '绑定') : multiple ? '导入' : '导入到节点'}
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  )
}

const closeBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 28,
  height: 28,
  border: 'none',
  borderRadius: 8,
  background: 'transparent',
  color: 'var(--text-muted)',
  cursor: 'pointer',
}
