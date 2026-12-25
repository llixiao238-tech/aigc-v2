import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  Check,
  Download,
  Eye,
  Image as ImageIcon,
  Layers,
  MoreHorizontal,
  Pencil,
  Pin,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  PERSONALIZATION_KEYS,
  deleteLibraryAsset,
  fetchLibraryAssets,
  getLibraryAssetUrl,
  ipKindToLegacyCategory,
  isAudioAsset,
  isVideoAsset,
  normalizeIpKind,
  parseAssetTags,
  resolvePersonalFileUrl,
  toggleLibraryAssetPin,
  updateLibraryAsset,
  uploadLibraryAsset,
  type AssetIpKind,
  type LibraryAssetDto,
  type UpdateLibraryAssetRequest,
} from '../../api/personalization'
import { usePersonalizationStore } from '../../stores/personalizationStore'
import { clampFixedMenuPos } from '../workspace/menuPosition'

/* ============================ Constants ============================ */

export interface PersonalAssetsSectionProps {
  searchQuery: string
  uploadTriggerSeq: number
  batchMode: boolean
  onBatchModeChange: (v: boolean) => void
}

type IpKindFilter = AssetIpKind | 'ALL'

const IP_KIND_OPTIONS: Array<{ value: AssetIpKind; label: string }> = [
  { value: 'CHARACTER', label: '角色' },
  { value: 'STYLE', label: '风格' },
  { value: 'SCENE', label: '场景' },
  { value: 'PROP', label: '道具' },
  { value: 'VOICE', label: '声音' },
]

const IP_KIND_FILTERS: Array<{ value: IpKindFilter; label: string }> = [
  { value: 'ALL', label: '全部' },
  ...IP_KIND_OPTIONS,
]

const IP_KIND_LABEL: Record<AssetIpKind, string> = {
  CHARACTER: '角色',
  STYLE: '风格',
  SCENE: '场景',
  PROP: '道具',
  VOICE: '声音',
}

const EXCLUDED_LEGACY_CATEGORIES = new Set(['WORK', 'THREE_D_MODEL', 'SUBTITLE'])
const MAX_TAGS_PER_ASSET = 5
const MAX_TAG_BAR_ITEMS = 8
const MAX_DESC_LENGTH = 200
const AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|aac|flac|opus)$/i

const WAVEFORM_BASE = [24, 42, 68, 34, 82, 54, 92, 46, 74, 38, 62, 28, 48, 32]

function getWaveformBars(id: number): number[] {
  const seed = Math.abs(id || 1)
  return WAVEFORM_BASE.map((base, idx) => {
    const jitter = ((seed * (idx + 7) * 19) % 26) - 13
    return Math.max(18, Math.min(94, base + jitter))
  })
}

function isAudioFile(file: File): boolean {
  if (file.type.toLowerCase().startsWith('audio/')) return true
  return AUDIO_EXT_RE.test(file.name)
}

function triggerAssetDownload(asset: LibraryAssetDto): void {
  const url = resolvePersonalFileUrl(asset.fileRef)
  if (!url) return
  const a = document.createElement('a')
  a.href = url
  a.download = asset.name || 'asset'
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

function sortAssets(list: LibraryAssetDto[]): LibraryAssetDto[] {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinDiff !== 0) return pinDiff
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0
    if (Number.isFinite(tb) && Number.isFinite(ta) && tb !== ta) return tb - ta
    return (b.id ?? 0) - (a.id ?? 0)
  })
}

/* ============================ Corner Brackets ============================ */

function HoverCorners() {
  return (
    <div className="pl-hover-corners" aria-hidden="true">
      {(['tl', 'tr', 'bl', 'br'] as const).map((pos) => (
        <span key={pos} className={`pl-corner ${pos}`}>
          <span className="pl-corner-breath">
            <svg viewBox="0 0 30 30" width="30" height="30" fill="none">
              <path
                d="M 1.75 26.5 L 1.75 17 A 15.25 15.25 0 0 1 17 1.75 L 26.5 1.75"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </span>
      ))}
    </div>
  )
}

/* ============================ Skeleton ============================ */

function AssetsSkeletonGrid() {
  return (
    <div className="pl-grid is-assets" aria-busy="true" aria-label="加载常驻资产">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="pl-skel-frame is-aspect-4-3" />
          <div className="pl-skel-line" style={{ width: `${52 + (i % 3) * 14}%` }} />
        </div>
      ))}
    </div>
  )
}

/* ============================ Main Section ============================ */

export default function PersonalAssetsSection({
  searchQuery,
  uploadTriggerSeq,
  batchMode,
  onBatchModeChange,
}: PersonalAssetsSectionProps) {
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const lastUploadSeqRef = useRef(uploadTriggerSeq)
  const dragDepthRef = useRef(0)
  const whisperTimerRef = useRef<number | null>(null)

  const [kindFilter, setKindFilter] = useState<IpKindFilter>('ALL')
  const [tagFilter, setTagFilter] = useState<string>('')
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [inspectAssetId, setInspectAssetId] = useState<number | null>(null)
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<string>('')
  const [syncWhisper, setSyncWhisper] = useState<string>('')
  const [errorWhisper, setErrorWhisper] = useState<string>('')

  const [cardMenu, setCardMenu] = useState<{
    asset: LibraryAssetDto
    left: number
    top: number
  } | null>(null)

  const [confirmState, setConfirmState] = useState<
    | { mode: 'single'; asset: LibraryAssetDto }
    | { mode: 'batch'; ids: number[] }
    | null
  >(null)

  const flashWhisper = useCallback((msg: string, isError = false) => {
    if (whisperTimerRef.current != null) {
      window.clearTimeout(whisperTimerRef.current)
    }
    if (isError) {
      setErrorWhisper(msg)
      setSyncWhisper('')
    } else {
      setSyncWhisper(msg)
      setErrorWhisper('')
    }
    whisperTimerRef.current = window.setTimeout(() => {
      setSyncWhisper('')
      setErrorWhisper('')
      whisperTimerRef.current = null
    }, isError ? 3400 : 1600)
  }, [])

  useEffect(() => {
    return () => {
      if (whisperTimerRef.current != null) {
        window.clearTimeout(whisperTimerRef.current)
      }
    }
  }, [])

  const { data: rawAssets = [], isLoading } = useQuery({
    queryKey: PERSONALIZATION_KEYS.assets,
    queryFn: () => fetchLibraryAssets(),
  })

  const syncAfterMutation = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: PERSONALIZATION_KEYS.assets })
    void usePersonalizationStore.getState().refreshAssets()
  }, [queryClient])

  // Clean & sorted personal IP assets (defensively exclude legacy WORK / 3D / SUBTITLE)
  const assets = useMemo(() => {
    const clean = rawAssets.filter((a) => {
      const cat = String(a.category || '').toUpperCase()
      return !EXCLUDED_LEGACY_CATEGORIES.has(cat)
    })
    return sortAssets(clean)
  }, [rawAssets])

  // Compute top 8 most-used tags (within current ipKind filter; auto-hidden if 0)
  const topTags = useMemo(() => {
    const scopeList =
      kindFilter === 'ALL'
        ? assets
        : assets.filter((a) => normalizeIpKind(a) === kindFilter)
    const counts = new Map<string, number>()
    for (const a of scopeList) {
      for (const tag of parseAssetTags(a.tags)) {
        counts.set(tag, (counts.get(tag) || 0) + 1)
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, MAX_TAG_BAR_ITEMS)
      .map(([tag]) => tag)
  }, [assets, kindFilter])

  // Clear tag filter if it no longer exists under the chosen ipKind
  useEffect(() => {
    if (tagFilter && !topTags.includes(tagFilter)) {
      setTagFilter('')
    }
  }, [tagFilter, topTags])

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return assets.filter((a) => {
      if (kindFilter !== 'ALL' && normalizeIpKind(a) !== kindFilter) return false
      const tags = parseAssetTags(a.tags)
      if (tagFilter && !tags.includes(tagFilter)) return false
      if (!q) return true
      return (
        (a.name || '').toLowerCase().includes(q) ||
        (a.description || '').toLowerCase().includes(q) ||
        tags.some((t) => t.toLowerCase().includes(q))
      )
    })
  }, [assets, kindFilter, tagFilter, searchQuery])

  const inspectAsset = useMemo(
    () => (inspectAssetId != null ? assets.find((a) => a.id === inspectAssetId) ?? null : null),
    [assets, inspectAssetId],
  )

  // Clear selection whenever batchMode turns off
  useEffect(() => {
    if (!batchMode) {
      setSelectedIds(new Set())
    } else {
      setCardMenu(null)
    }
  }, [batchMode])

  // Trigger native file picker when parent header CTA increments uploadTriggerSeq
  useEffect(() => {
    if (uploadTriggerSeq !== lastUploadSeqRef.current) {
      lastUploadSeqRef.current = uploadTriggerSeq
      fileInputRef.current?.click()
    }
  }, [uploadTriggerSeq])

  // Esc peel order: confirm modal -> card menu (inspector handles its own Esc so pending debounces flush)
  useEffect(() => {
    if (!confirmState && !cardMenu) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (confirmState) {
        e.stopPropagation()
        setConfirmState(null)
        return
      }
      if (cardMenu) {
        e.stopPropagation()
        setCardMenu(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmState, cardMenu])

  /* ============================ Mutations ============================ */

  const updateMutation = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: UpdateLibraryAssetRequest }) =>
      updateLibraryAsset(id, patch),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: PERSONALIZATION_KEYS.assets })
      const prev = queryClient.getQueryData<LibraryAssetDto[]>(PERSONALIZATION_KEYS.assets)
      if (prev) {
        queryClient.setQueryData<LibraryAssetDto[]>(
          PERSONALIZATION_KEYS.assets,
          prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        )
      }
      return { prev }
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<LibraryAssetDto[]>(PERSONALIZATION_KEYS.assets, (cur) =>
        cur ? cur.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)) : cur,
      )
      flashWhisper('已同步')
      void usePersonalizationStore.getState().refreshAssets()
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(PERSONALIZATION_KEYS.assets, ctx.prev)
      }
      flashWhisper(err instanceof Error ? err.message : '保存失败', true)
    },
  })

  const pinMutation = useMutation({
    mutationFn: ({ id, pinned }: { id: number; pinned: boolean }) =>
      toggleLibraryAssetPin(id, pinned),
    onMutate: async ({ id, pinned }) => {
      await queryClient.cancelQueries({ queryKey: PERSONALIZATION_KEYS.assets })
      const prev = queryClient.getQueryData<LibraryAssetDto[]>(PERSONALIZATION_KEYS.assets)
      if (prev) {
        queryClient.setQueryData<LibraryAssetDto[]>(
          PERSONALIZATION_KEYS.assets,
          prev.map((item) => (item.id === id ? { ...item, pinned } : item)),
        )
      }
      return { prev }
    },
    onSuccess: () => {
      flashWhisper('已同步')
      void syncAfterMutation()
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(PERSONALIZATION_KEYS.assets, ctx.prev)
      }
      flashWhisper(err instanceof Error ? err.message : '置顶更新失败', true)
    },
  })

  const deleteSingleMutation = useMutation({
    mutationFn: (id: number) => deleteLibraryAsset(id),
    onSuccess: (_data, deletedId) => {
      setConfirmState(null)
      if (inspectAssetId === deletedId) setInspectAssetId(null)
      setSelectedIds((prev) => {
        if (!prev.has(deletedId)) return prev
        const next = new Set(prev)
        next.delete(deletedId)
        return next
      })
      flashWhisper('已移出常驻资产')
      void syncAfterMutation()
    },
    onError: (err) => {
      flashWhisper(err instanceof Error ? err.message : '删除失败', true)
    },
  })

  const batchDeleteMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      // SQLite single-write-lock safe: serial deletion
      for (const id of ids) {
        await deleteLibraryAsset(id)
      }
    },
    onSuccess: (_data, ids) => {
      setConfirmState(null)
      if (inspectAssetId != null && ids.includes(inspectAssetId)) {
        setInspectAssetId(null)
      }
      setSelectedIds(new Set())
      onBatchModeChange(false)
      flashWhisper(`已移出 ${ids.length} 项资产`)
      void syncAfterMutation()
    },
    onError: (err) => {
      flashWhisper(err instanceof Error ? err.message : '批量删除失败', true)
      void syncAfterMutation()
    },
  })

  /* ============================ Upload Handlers ============================ */

  const uploadFiles = useCallback(
    async (fileList: File[]) => {
      const valid = fileList.filter((f) => {
        const type = f.type.toLowerCase()
        return (
          type.startsWith('image/') ||
          type.startsWith('video/') ||
          type.startsWith('audio/') ||
          isAudioFile(f) ||
          /\.(png|jpe?g|webp|gif|avif|mp4|webm|mov|m4v)$/i.test(f.name)
        )
      })
      if (valid.length === 0) {
        flashWhisper('仅支持图片、视频或音频文件', true)
        return
      }

      let uploadedCount = 0
      let failedMsg = ''
      for (let i = 0; i < valid.length; i += 1) {
        const file = valid[i]
        setUploadProgress(
          valid.length > 1 ? `上传中 ${i + 1}/${valid.length}…` : '上传中…',
        )
        const inferredKind: AssetIpKind = isAudioFile(file)
          ? 'VOICE'
          : kindFilter !== 'ALL'
            ? kindFilter
            : 'STYLE'
        try {
          await uploadLibraryAsset(file, { ipKind: inferredKind })
          uploadedCount += 1
        } catch (err) {
          failedMsg = err instanceof Error ? err.message : '上传失败'
        }
      }

      setUploadProgress('')
      if (uploadedCount > 0) {
        await syncAfterMutation()
        flashWhisper(
          failedMsg
            ? `已上传 ${uploadedCount} 项（部分失败）`
            : uploadedCount > 1
              ? `已上传 ${uploadedCount} 项资产`
              : '已同步',
        )
      } else if (failedMsg) {
        flashWhisper(failedMsg, true)
      }
    },
    [flashWhisper, kindFilter, syncAfterMutation],
  )

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length > 0) {
      void uploadFiles(files)
    }
  }

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    dragDepthRef.current += 1
    if (!dragOver) setDragOver(true)
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDragOver(false)
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepthRef.current = 0
    setDragOver(false)
    const files = Array.from(e.dataTransfer?.files || [])
    if (files.length > 0) {
      void uploadFiles(files)
    }
  }

  /* ============================ Card Interactions ============================ */

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const startInlineRename = (asset: LibraryAssetDto) => {
    setRenamingId(asset.id)
    setRenameDraft(asset.name || '')
  }

  const commitInlineRename = (asset: LibraryAssetDto) => {
    const trimmed = renameDraft.trim()
    setRenamingId(null)
    if (!trimmed || trimmed === (asset.name || '').trim()) return
    updateMutation.mutate({ id: asset.id, patch: { name: trimmed } })
  }

  const openCardMenuAt = (
    asset: LibraryAssetDto,
    anchorX: number,
    anchorY: number,
    anchorTopY?: number,
    alignRight = true,
  ) => {
    const pos = clampFixedMenuPos({
      anchorX,
      anchorY,
      anchorTopY,
      menuWidth: 162,
      menuHeight: 196,
      alignRight,
      openUpIfOverflow: true,
    })
    setCardMenu({ asset, left: pos.left, top: pos.top })
  }

  const handleCardClick = (asset: LibraryAssetDto) => {
    if (renamingId === asset.id) return
    if (batchMode) {
      toggleSelect(asset.id)
      return
    }
    setInspectAssetId(asset.id)
  }

  const allVisibleSelected =
    filteredAssets.length > 0 && filteredAssets.every((a) => selectedIds.has(a.id))

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredAssets.map((a) => a.id)))
    }
  }

  const hasLocalFilter = kindFilter !== 'ALL' || Boolean(tagFilter)
  const hasSearch = Boolean(searchQuery.trim())
  const isFiltered = hasLocalFilter || hasSearch
  const confirmBusy = deleteSingleMutation.isPending || batchDeleteMutation.isPending

  const handleConfirmDelete = () => {
    if (!confirmState) return
    if (confirmState.mode === 'single') {
      deleteSingleMutation.mutate(confirmState.asset.id)
    } else {
      batchDeleteMutation.mutate(confirmState.ids)
    }
  }

  return (
    <div
      className={`pl-dropzone${dragOver ? ' is-dragover' : ''}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden native multi-file input (zero upload modal) */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*"
        style={{ display: 'none' }}
        onChange={handleFileInputChange}
      />

      {/* 1-Line Filter Bar */}
      <div className="pl-filter-bar">
        <div className="pl-filter-left">
          <div className="pl-filter-pills" role="tablist" aria-label="资产分类筛选">
            {IP_KIND_FILTERS.map((opt) => {
              const active = kindFilter === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`pl-filter-pill${active ? ' is-active' : ''}`}
                  onClick={() => setKindFilter(opt.value)}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>

        {(uploadProgress || errorWhisper || syncWhisper) && (
          <span
            className="pl-sync-whisper"
            role="status"
            style={errorWhisper ? { color: 'var(--pl-danger)' } : undefined}
          >
            {uploadProgress || errorWhisper || syncWhisper}
          </span>
        )}
      </div>

      {/* Flat #tag filter row (auto-hidden when 0 tags exist) */}
      {topTags.length > 0 && (
        <div className="pl-tag-bar" aria-label="标签筛选">
          {topTags.map((tag) => {
            const active = tagFilter === tag
            return (
              <button
                key={tag}
                type="button"
                className={`pl-tag-chip${active ? ' is-active' : ''}`}
                onClick={() => setTagFilter((cur) => (cur === tag ? '' : tag))}
              >
                #{tag}
              </button>
            )
          })}
        </div>
      )}

      {/* Drag-over subtle darkroom rim banner */}
      {dragOver && (
        <div className="pl-drop-banner">
          松开即可上传至常驻资产（支持图片、视频与音频）
        </div>
      )}

      {/* Main Grid / Skeleton / Optical Empty State */}
      {isLoading ? (
        <AssetsSkeletonGrid />
      ) : filteredAssets.length === 0 ? (
        <div className="pl-empty">
          <div className="pl-empty-frame" aria-hidden="true">
            <span className="pl-empty-corner tl" />
            <span className="pl-empty-corner tr" />
            <span className="pl-empty-corner bl" />
            <span className="pl-empty-corner br" />
            {isFiltered ? (
              <Layers size={20} strokeWidth={1.6} />
            ) : (
              <Upload size={20} strokeWidth={1.6} />
            )}
          </div>
          <div className="pl-empty-title">
            {isFiltered ? '没有匹配的常驻资产' : '沉淀跨项目复用的资产'}
          </div>
          <div className="pl-empty-sub">
            {hasLocalFilter
              ? '尝试调整分类、标签或搜索关键词，也可以直接拖入新文件。'
              : hasSearch
                ? '尝试调整关键词或按 Esc 清除搜索。'
                : '拖拽主角、参考图或专属音色到此，画布输入 @ 即可直接召唤。'}
          </div>
          {hasLocalFilter ? (
            <div className="pl-empty-actions">
              <button
                type="button"
                className="pl-secondary-btn"
                onClick={() => {
                  setKindFilter('ALL')
                  setTagFilter('')
                }}
              >
                重置筛选
              </button>
            </div>
          ) : !hasSearch ? (
            <div className="pl-empty-actions">
              <button
                type="button"
                className="pl-primary-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13.5} strokeWidth={2.2} />
                <span>选择文件</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="pl-grid is-assets">
          {filteredAssets.map((asset) => {
            const kind = normalizeIpKind(asset)
            const audio = isAudioAsset(asset)
            const video = !audio && isVideoAsset(asset)
            const mediaUrl = resolvePersonalFileUrl(asset.fileRef)
            const thumbUrl = getLibraryAssetUrl(asset)
            const isSelected = selectedIds.has(asset.id)
            const menuOpen = cardMenu?.asset.id === asset.id
            const isRenaming = renamingId === asset.id

            return (
              <AssetCard
                key={asset.id}
                asset={asset}
                kind={kind}
                audio={audio}
                video={video}
                mediaUrl={mediaUrl}
                thumbUrl={thumbUrl}
                batchMode={batchMode}
                selected={isSelected}
                menuOpen={menuOpen}
                isRenaming={isRenaming}
                renameDraft={renameDraft}
                onRenameDraftChange={setRenameDraft}
                onStartRename={() => startInlineRename(asset)}
                onCommitRename={() => commitInlineRename(asset)}
                onCancelRename={() => setRenamingId(null)}
                onClick={() => handleCardClick(asset)}
                onTogglePin={() =>
                  pinMutation.mutate({ id: asset.id, pinned: !asset.pinned })
                }
                onOpenMenu={(anchorX, anchorY, anchorTopY, alignRight) =>
                  openCardMenuAt(asset, anchorX, anchorY, anchorTopY, alignRight)
                }
              />
            )
          })}
        </div>
      )}

      {/* Card ··· / Context Portal Menu (body zoom: 1.2 safe) */}
      {cardMenu &&
        createPortal(
          <div className="pl-portal-root">
            <div
              className="pl-popover-backdrop"
              onClick={() => setCardMenu(null)}
              onContextMenu={(e) => {
                e.preventDefault()
                setCardMenu(null)
              }}
            />
            <div
              className="pl-popover"
              role="menu"
              style={{ left: cardMenu.left, top: cardMenu.top, width: 162 }}
            >
              <button
                type="button"
                role="menuitem"
                className="pl-pop-item"
                onClick={() => {
                  const id = cardMenu.asset.id
                  setCardMenu(null)
                  setInspectAssetId(id)
                }}
              >
                <Eye size={13.5} strokeWidth={1.85} />
                <span>编辑详情</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="pl-pop-item"
                onClick={() => {
                  const target = cardMenu.asset
                  setCardMenu(null)
                  startInlineRename(target)
                }}
              >
                <Pencil size={13.5} strokeWidth={1.85} />
                <span>重命名</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="pl-pop-item"
                onClick={() => {
                  const target = cardMenu.asset
                  setCardMenu(null)
                  pinMutation.mutate({ id: target.id, pinned: !target.pinned })
                }}
              >
                <Pin size={13.5} strokeWidth={1.85} />
                <span>{cardMenu.asset.pinned ? '取消置顶' : '置顶资产'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="pl-pop-item"
                onClick={() => {
                  const target = cardMenu.asset
                  setCardMenu(null)
                  triggerAssetDownload(target)
                }}
              >
                <Download size={13.5} strokeWidth={1.85} />
                <span>下载</span>
              </button>
              <div className="pl-pop-sep" />
              <button
                type="button"
                role="menuitem"
                className="pl-pop-item is-danger"
                onClick={() => {
                  const target = cardMenu.asset
                  setCardMenu(null)
                  setConfirmState({ mode: 'single', asset: target })
                }}
              >
                <Trash2 size={13.5} strokeWidth={1.85} />
                <span>删除</span>
              </button>
            </div>
          </div>,
          document.body,
        )}

      {/* Batch Mode Bottom Floating Dock */}
      {createPortal(
        <div className="pl-portal-root">
          <AnimatePresence>
            {batchMode && (
              <motion.div
                key="batch-dock"
                className="pl-batch-dock"
                initial={{ opacity: 0, y: 18, x: '-50%' }}
                animate={{ opacity: 1, y: 0, x: '-50%' }}
                exit={{ opacity: 0, y: 14, x: '-50%' }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                <button
                  type="button"
                  className="pl-batch-all"
                  onClick={toggleSelectAll}
                  disabled={filteredAssets.length === 0}
                >
                  <span
                    className={`pl-batch-box${allVisibleSelected ? ' is-checked' : ''}`}
                    aria-hidden="true"
                  >
                    {allVisibleSelected && <Check size={11} strokeWidth={3} />}
                  </span>
                  <span>全选</span>
                </button>

                <span className="pl-batch-count pl-tabular">
                  已选 <strong>{selectedIds.size}</strong> 项
                </span>

                <button
                  type="button"
                  className="pl-danger-btn"
                  disabled={selectedIds.size === 0 || batchDeleteMutation.isPending}
                  onClick={() =>
                    setConfirmState({ mode: 'batch', ids: Array.from(selectedIds) })
                  }
                >
                  <Trash2 size={13.5} strokeWidth={1.9} />
                  <span>{batchDeleteMutation.isPending ? '移出中…' : '删除选中'}</span>
                </button>

                <button
                  type="button"
                  className="pl-secondary-btn"
                  onClick={() => onBatchModeChange(false)}
                >
                  完成
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>,
        document.body,
      )}

      {/* 460px Floating Slide-Over Inspector */}
      <AssetInspectorDrawer
        asset={inspectAsset}
        saving={updateMutation.isPending}
        escBlocked={Boolean(confirmState || cardMenu)}
        onClose={() => setInspectAssetId(null)}
        onSave={(id, patch) => updateMutation.mutate({ id, patch })}
        onTogglePin={(id, pinned) => pinMutation.mutate({ id, pinned })}
        onRequestDelete={(asset) => setConfirmState({ mode: 'single', asset })}
      />

      {/* Calm Monochrome Delete Confirmation */}
      {createPortal(
        <div className="pl-portal-root">
          <AnimatePresence>
            {confirmState && (
              <motion.div
                key="confirm-overlay"
                className="pl-modal-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={(e) => {
                  if (e.target === e.currentTarget && !confirmBusy) setConfirmState(null)
                }}
              >
              <motion.div
                className="pl-modal"
                role="alertdialog"
                aria-modal="true"
                aria-label="移出常驻资产"
                initial={{ opacity: 0, y: 10, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="pl-modal-head">
                  <span className="pl-modal-title">
                    {confirmState.mode === 'single'
                      ? `移出「${confirmState.asset.name || '未命名资产'}」？`
                      : `移出选中的 ${confirmState.ids.length} 项资产？`}
                  </span>
                  <button
                    type="button"
                    className="pl-drawer-close"
                    aria-label="关闭"
                    disabled={confirmBusy}
                    onClick={() => setConfirmState(null)}
                  >
                    <X size={15} />
                  </button>
                </div>
                <p className="pl-modal-desc">
                  仅移出常驻资产，不影响历史项目画布与素材。
                </p>
                <div className="pl-modal-actions">
                  <button
                    type="button"
                    className="pl-secondary-btn"
                    disabled={confirmBusy}
                    onClick={() => setConfirmState(null)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="pl-danger-btn"
                    disabled={confirmBusy}
                    onClick={handleConfirmDelete}
                  >
                    <Trash2 size={13.5} strokeWidth={1.9} />
                    <span>{confirmBusy ? '移出中…' : '确认删除'}</span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </div>
  )
}

/* ============================ Frameless Asset Card ============================ */

interface AssetCardProps {
  asset: LibraryAssetDto
  kind: AssetIpKind
  audio: boolean
  video: boolean
  mediaUrl: string
  thumbUrl: string
  batchMode: boolean
  selected: boolean
  menuOpen: boolean
  isRenaming: boolean
  renameDraft: string
  onRenameDraftChange: (v: string) => void
  onStartRename: () => void
  onCommitRename: () => void
  onCancelRename: () => void
  onClick: () => void
  onTogglePin: () => void
  onOpenMenu: (
    anchorX: number,
    anchorY: number,
    anchorTopY?: number,
    alignRight?: boolean,
  ) => void
}

function AssetCard({
  asset,
  kind,
  audio,
  video,
  mediaUrl,
  thumbUrl,
  batchMode,
  selected,
  menuOpen,
  isRenaming,
  renameDraft,
  onRenameDraftChange,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onClick,
  onTogglePin,
  onOpenMenu,
}: AssetCardProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const bars = useMemo(() => (audio ? getWaveformBars(asset.id) : []), [audio, asset.id])

  const handleMouseEnter = () => {
    if (!video || !videoRef.current) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    videoRef.current.play().catch(() => {})
  }

  const handleMouseLeave = () => {
    if (!video || !videoRef.current) return
    videoRef.current.pause()
    try {
      videoRef.current.currentTime = 0
    } catch {
      // ignore unseekable metadata state
    }
  }

  const handleContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (batchMode) return
    e.preventDefault()
    onOpenMenu(e.clientX, e.clientY, e.clientY, false)
  }

  return (
    <div
      className={`pl-card${selected ? ' is-selected' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={asset.name || '未命名资产'}
      onClick={batchMode ? onClick : undefined}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onContextMenu={handleContextMenu}
      onKeyDown={(e) => {
        if (isRenaming || e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
    >
      <div className="pl-frame-wrap" onClick={!batchMode ? onClick : undefined}>
        <div className="pl-frame is-aspect-4-3">
          {audio ? (
            <div className="pl-audio-cover" aria-hidden="true">
              {bars.map((h, i) => (
                <span
                  key={i}
                  className="pl-audio-bar"
                  style={{ height: `${Math.round(h * 0.42)}px` }}
                />
              ))}
            </div>
          ) : video && mediaUrl ? (
            <video
              ref={videoRef}
              className="pl-media"
              src={mediaUrl}
              poster={asset.thumbnailRef ? resolvePersonalFileUrl(asset.thumbnailRef) : undefined}
              muted
              loop
              playsInline
              preload="metadata"
            />
          ) : thumbUrl ? (
            <img
              className="pl-media"
              src={thumbUrl}
              alt={asset.name || ''}
              loading="lazy"
            />
          ) : (
            <div className="pl-audio-cover" aria-hidden="true">
              <ImageIcon size={22} strokeWidth={1.5} style={{ opacity: 0.42 }} />
            </div>
          )}

          <div className="pl-frame-vignette" aria-hidden="true" />

          {batchMode ? (
            <span
              className={`pl-select-check${selected ? ' is-selected' : ''}`}
              aria-hidden="true"
            >
              {selected && <Check size={13} strokeWidth={2.7} />}
            </span>
          ) : (
            <div className={`pl-card-hover-acts${menuOpen ? ' is-open' : ''}`}>
              <button
                type="button"
                className={`pl-card-act-btn${asset.pinned ? ' is-active' : ''}`}
                aria-label={asset.pinned ? '取消置顶' : '置顶'}
                title={asset.pinned ? '取消置顶' : '置顶'}
                onClick={(e) => {
                  e.stopPropagation()
                  onTogglePin()
                }}
              >
                <Pin size={13} strokeWidth={1.9} />
              </button>
              <button
                type="button"
                className={`pl-card-act-btn${menuOpen ? ' is-active' : ''}`}
                aria-label="更多操作"
                aria-expanded={menuOpen}
                title="更多操作"
                onClick={(e) => {
                  e.stopPropagation()
                  const rect = e.currentTarget.getBoundingClientRect()
                  onOpenMenu(rect.right, rect.bottom + 6, rect.top, true)
                }}
              >
                <MoreHorizontal size={14} strokeWidth={1.9} />
              </button>
            </div>
          )}
        </div>

        <HoverCorners />
      </div>

      {/* Single-line below-frame caption */}
      <div className="pl-meta">
        <div className="pl-title-row">
          <div className="pl-title-main">
            {isRenaming ? (
              <input
                className="pl-name-input"
                autoFocus
                value={renameDraft}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => onRenameDraftChange(e.target.value)}
                onBlur={onCommitRename}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    onCommitRename()
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    onCancelRename()
                  }
                }}
              />
            ) : (
              <span
                className="pl-name"
                title={`${asset.name || '未命名资产'}（双击重命名）`}
                onDoubleClick={(e) => {
                  if (batchMode) return
                  e.stopPropagation()
                  onStartRename()
                }}
              >
                {asset.name || '未命名资产'}
              </span>
            )}
          </div>

          <div className="pl-meta-right">
            {asset.pinned && <span className="pl-pin-dot" title="已置顶" />}
            <span className="pl-role-label">{IP_KIND_LABEL[kind]}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ============================ 460px Slide-Over Inspector ============================ */

interface AssetInspectorDrawerProps {
  asset: LibraryAssetDto | null
  saving: boolean
  escBlocked: boolean
  onClose: () => void
  onSave: (id: number, patch: UpdateLibraryAssetRequest) => void
  onTogglePin: (id: number, pinned: boolean) => void
  onRequestDelete: (asset: LibraryAssetDto) => void
}

function AssetInspectorDrawer({
  asset,
  saving,
  escBlocked,
  onClose,
  onSave,
  onTogglePin,
  onRequestDelete,
}: AssetInspectorDrawerProps) {
  const [nameDraft, setNameDraft] = useState('')
  const [kindDraft, setKindDraft] = useState<AssetIpKind>('STYLE')
  const [descDraft, setDescDraft] = useState('')
  const [tagsDraft, setTagsDraft] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [justSaved, setJustSaved] = useState(false)

  const loadedIdRef = useRef<number | null>(null)
  const descTimerRef = useRef<number | null>(null)
  const nameTimerRef = useRef<number | null>(null)
  const savedHintTimerRef = useRef<number | null>(null)
  const assetRef = useRef<LibraryAssetDto | null>(asset)
  assetRef.current = asset

  const pulseSaved = useCallback(() => {
    setJustSaved(true)
    if (savedHintTimerRef.current != null) window.clearTimeout(savedHintTimerRef.current)
    savedHintTimerRef.current = window.setTimeout(() => {
      setJustSaved(false)
      savedHintTimerRef.current = null
    }, 1400)
  }, [])

  // Sync draft state only when opening, closing, or switching to a different asset ID
  const assetId = asset?.id ?? null
  useEffect(() => {
    if (loadedIdRef.current === assetId) return

    if (descTimerRef.current != null) {
      window.clearTimeout(descTimerRef.current)
      descTimerRef.current = null
    }
    if (nameTimerRef.current != null) {
      window.clearTimeout(nameTimerRef.current)
      nameTimerRef.current = null
    }

    loadedIdRef.current = assetId
    const cur = assetRef.current
    if (!cur) return
    setNameDraft(cur.name || '')
    setKindDraft(normalizeIpKind(cur))
    setDescDraft(cur.description || '')
    setTagsDraft(parseAssetTags(cur.tags).slice(0, MAX_TAGS_PER_ASSET))
    setTagInput('')
    setJustSaved(false)
  }, [assetId])

  useEffect(() => {
    return () => {
      if (descTimerRef.current != null) window.clearTimeout(descTimerRef.current)
      if (nameTimerRef.current != null) window.clearTimeout(nameTimerRef.current)
      if (savedHintTimerRef.current != null) window.clearTimeout(savedHintTimerRef.current)
    }
  }, [])

  const commitName = useCallback(
    (nextName: string) => {
      const cur = assetRef.current
      if (!cur) return
      const trimmed = nextName.trim()
      if (!trimmed || trimmed === (cur.name || '').trim()) return
      onSave(cur.id, { name: trimmed })
      pulseSaved()
    },
    [onSave, pulseSaved],
  )

  const handleNameChange = (val: string) => {
    setNameDraft(val)
    if (nameTimerRef.current != null) window.clearTimeout(nameTimerRef.current)
    nameTimerRef.current = window.setTimeout(() => {
      nameTimerRef.current = null
      commitName(val)
    }, 520)
  }

  const handleKindSelect = (nextKind: AssetIpKind) => {
    if (!asset || nextKind === kindDraft) return
    setKindDraft(nextKind)
    onSave(asset.id, {
      ipKind: nextKind,
      category: ipKindToLegacyCategory(nextKind),
    })
    pulseSaved()
  }

  const commitDesc = useCallback(
    (nextDesc: string) => {
      const cur = assetRef.current
      if (!cur) return
      const normalized = nextDesc.trim().slice(0, MAX_DESC_LENGTH)
      if (normalized === (cur.description || '').trim()) return
      onSave(cur.id, { description: normalized })
      pulseSaved()
    },
    [onSave, pulseSaved],
  )

  const handleDescChange = (val: string) => {
    const clipped = val.slice(0, MAX_DESC_LENGTH)
    setDescDraft(clipped)
    if (descTimerRef.current != null) window.clearTimeout(descTimerRef.current)
    descTimerRef.current = window.setTimeout(() => {
      descTimerRef.current = null
      commitDesc(clipped)
    }, 520)
  }

  const commitTags = (nextTags: string[]) => {
    if (!asset) return
    setTagsDraft(nextTags)
    onSave(asset.id, { tags: nextTags })
    pulseSaved()
  }

  const addTagFromInput = (raw: string) => {
    const clean = raw.replace(/^#+/, '').trim()
    if (!clean) {
      setTagInput('')
      return
    }
    if (tagsDraft.length >= MAX_TAGS_PER_ASSET || tagsDraft.includes(clean)) {
      setTagInput('')
      return
    }
    setTagInput('')
    commitTags([...tagsDraft, clean])
  }

  const handleTagKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
      e.preventDefault()
      addTagFromInput(tagInput)
    } else if (e.key === 'Backspace' && !tagInput && tagsDraft.length > 0) {
      e.preventDefault()
      commitTags(tagsDraft.slice(0, -1))
    }
  }

  const handleRemoveTag = (tagToRemove: string) => {
    commitTags(tagsDraft.filter((t) => t !== tagToRemove))
  }

  const handleClose = useCallback(() => {
    if (nameTimerRef.current != null) {
      window.clearTimeout(nameTimerRef.current)
      nameTimerRef.current = null
      commitName(nameDraft)
    }
    if (descTimerRef.current != null) {
      window.clearTimeout(descTimerRef.current)
      descTimerRef.current = null
      commitDesc(descDraft)
    }
    onClose()
  }, [commitDesc, commitName, descDraft, nameDraft, onClose])

  // Esc closes inspector via handleClose so pending debounced edits always flush
  useEffect(() => {
    if (!assetId || escBlocked) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      handleClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [assetId, escBlocked, handleClose])

  const audio = asset ? isAudioAsset(asset) : false
  const video = asset ? !audio && isVideoAsset(asset) : false
  const fileUrl = asset ? resolvePersonalFileUrl(asset.fileRef) : ''
  const thumbUrl = asset ? getLibraryAssetUrl(asset) : ''

  return createPortal(
    <div className="pl-portal-root">
      <AnimatePresence>
        {asset && (
          <motion.div
            key="drawer-backdrop"
            className="pl-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={handleClose}
          />
        )}
        {asset && (
          <motion.aside
            key="drawer-panel"
            className="pl-drawer is-narrow"
            role="dialog"
            aria-modal="true"
            aria-label="资产详情"
            initial={{ opacity: 0, x: 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Header: inline editable name + quiet sync whisper + pin + close */}
            <div className="pl-drawer-head">
              <input
                className="pl-drawer-title-input"
                value={nameDraft}
                aria-label="资产名称"
                placeholder="输入资产名称"
                onChange={(e) => handleNameChange(e.target.value)}
                onBlur={() => {
                  if (nameTimerRef.current != null) {
                    window.clearTimeout(nameTimerRef.current)
                    nameTimerRef.current = null
                  }
                  commitName(nameDraft)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur()
                  }
                }}
              />

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                {(saving || justSaved) && (
                  <span className="pl-sync-whisper">
                    {saving ? '同步中…' : '已同步'}
                  </span>
                )}
                <button
                  type="button"
                  className="pl-drawer-close"
                  aria-label={asset.pinned ? '取消置顶' : '置顶'}
                  title={asset.pinned ? '取消置顶' : '置顶'}
                  style={asset.pinned ? { color: 'var(--pl-ink-1)' } : undefined}
                  onClick={() => onTogglePin(asset.id, !asset.pinned)}
                >
                  <Pin size={14} strokeWidth={1.9} />
                </button>
                <button
                  type="button"
                  className="pl-drawer-close"
                  aria-label="关闭详情"
                  onClick={handleClose}
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Body: Media Preview + Instant Auto-Save Metadata */}
            <div className="pl-drawer-body">
              <div className="pl-drawer-preview">
                {audio && fileUrl ? (
                  <audio controls src={fileUrl} preload="metadata" />
                ) : video && fileUrl ? (
                  <video
                    controls
                    playsInline
                    preload="metadata"
                    src={fileUrl}
                    poster={
                      asset.thumbnailRef ? resolvePersonalFileUrl(asset.thumbnailRef) : undefined
                    }
                  />
                ) : thumbUrl || fileUrl ? (
                  <img src={fileUrl || thumbUrl} alt={nameDraft || asset.name} />
                ) : (
                  <div
                    style={{
                      padding: '48px 0',
                      color: 'var(--pl-ink-3)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <ImageIcon size={24} strokeWidth={1.5} />
                    <span style={{ fontSize: 12 }}>暂无预览</span>
                  </div>
                )}
              </div>

              {/* 5-Pill IP Kind Selector */}
              <div className="pl-field">
                <div className="pl-field-label">
                  <span>分类</span>
                </div>
                <div className="pl-pill-group" role="radiogroup" aria-label="资产分类">
                  {IP_KIND_OPTIONS.map((opt) => {
                    const active = kindDraft === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`pl-pill${active ? ' is-active' : ''}`}
                        onClick={() => handleKindSelect(opt.value)}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* 1-2 line IP Consistency Note */}
              <div className="pl-field">
                <div className="pl-field-label">
                  <span>IP 一致性说明</span>
                  <span className="pl-tabular">
                    {descDraft.length}/{MAX_DESC_LENGTH}
                  </span>
                </div>
                <textarea
                  className="pl-textarea"
                  rows={3}
                  maxLength={MAX_DESC_LENGTH}
                  value={descDraft}
                  placeholder="记下角色外貌、固定色调、材质或音色特征，画布 @ 召唤时保持跨项目一致…"
                  onChange={(e) => handleDescChange(e.target.value)}
                  onBlur={() => {
                    if (descTimerRef.current != null) {
                      window.clearTimeout(descTimerRef.current)
                      descTimerRef.current = null
                    }
                    commitDesc(descDraft)
                  }}
                />
              </div>

              {/* Inline #tag Chips (max 5) */}
              <div className="pl-field">
                <div className="pl-field-label">
                  <span>标签</span>
                  <span className="pl-tabular">
                    {tagsDraft.length}/{MAX_TAGS_PER_ASSET}
                  </span>
                </div>
                <div className="pl-tags-editor">
                  {tagsDraft.map((tag) => (
                    <span key={tag} className="pl-tag-item">
                      <span>#{tag}</span>
                      <button
                        type="button"
                        aria-label={`移除标签 ${tag}`}
                        onClick={() => handleRemoveTag(tag)}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                  {tagsDraft.length < MAX_TAGS_PER_ASSET && (
                    <input
                      className="pl-tag-input"
                      value={tagInput}
                      placeholder={tagsDraft.length === 0 ? '输入标签回车添加…' : '添加标签…'}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={handleTagKeyDown}
                      onBlur={() => {
                        if (tagInput.trim()) addTagFromInput(tagInput)
                      }}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Footer: Delete + Download */}
            <div className="pl-drawer-foot">
              <button
                type="button"
                className="pl-danger-btn"
                onClick={() => onRequestDelete(asset)}
              >
                <Trash2 size={13.5} strokeWidth={1.9} />
                <span>删除</span>
              </button>
              <button
                type="button"
                className="pl-secondary-btn"
                onClick={() => triggerAssetDownload(asset)}
              >
                <Download size={13.5} strokeWidth={1.9} />
                <span>下载</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  )
}
