import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Image as ImageIcon,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import {
  PERSONALIZATION_KEYS,
  createSkill,
  deleteSkill,
  fetchLibraryAssets,
  fetchSkillDetail,
  fetchSkillReferenceContent,
  fetchSkillReferences,
  forkSkill,
  getLibraryAssetUrl,
  isAudioAsset,
  isVideoAsset,
  normalizeSkillType,
  resolvePersonalFileUrl,
  toggleSkillDefaultActive,
  updateSkill,
  uploadSkillRefImage,
  type LibraryAssetDto,
  type SkillDefaultParams,
  type SkillDetailDto,
  type SkillRefAsset,
  type SkillReferenceDto,
  type SkillSummaryDto,
  type SkillType,
  type UpsertSkillRequest,
} from '../../api/personalization'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import { Spinner } from '../../components/motion'
import { usePersonalizationStore } from '../../stores/personalizationStore'

export type SkillDrawerMode =
  | { kind: 'closed' }
  | { kind: 'create'; initialType?: SkillType }
  | { kind: 'detail'; skillId: number; initialSummary?: SkillSummaryDto }

interface SkillDetailDrawerProps {
  state: SkillDrawerMode
  onClose: () => void
  onSkillCreatedOrForked?: (skill: SkillDetailDto, action: 'create' | 'fork') => void
  onSkillDeleted?: (skillId: number) => void
  onFeedback?: (message: string, isError?: boolean) => void
}

const ASPECT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: '不限' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '21:9', label: '21:9' },
]

const DURATION_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: '不限' },
  { value: 4, label: '4s' },
  { value: 5, label: '5s' },
  { value: 6, label: '6s' },
  { value: 8, label: '8s' },
  { value: 10, label: '10s' },
]

const MAX_PROMPT_CHARS = 400
const MAX_REF_ASSETS = 3
const MAX_REF_FILE_BYTES = 10 * 1024 * 1024

function resolveRefThumbUrl(ref: SkillRefAsset): string {
  return resolveMediaUrl(resolvePersonalFileUrl(ref.previewUrl || ref.fileRef))
}

function buildDefaultParams(
  aspectRatio: string,
  durationSec: number | null,
  existing?: SkillDefaultParams | null,
): SkillDefaultParams | null {
  const next: SkillDefaultParams = {}
  if (existing?.model) next.model = existing.model
  if (existing?.resolution) next.resolution = existing.resolution
  if (existing?.appliesTo) next.appliesTo = existing.appliesTo
  if (aspectRatio) next.aspectRatio = aspectRatio
  if (durationSec != null) next.durationSec = durationSec
  return Object.keys(next).length > 0 ? next : null
}

function renderSanitizedMarkdown(source: string): string {
  const trimmed = source.trim()
  if (!trimmed) return ''
  const rawHtml = marked.parse(trimmed, { gfm: true, breaks: true, async: false }) as string
  return DOMPurify.sanitize(rawHtml)
}

function DarkroomMarkdown({ source }: { source: string }) {
  const html = useMemo(() => renderSanitizedMarkdown(source), [source])
  if (!html) {
    return (
      <div style={{ fontSize: 12.5, color: 'var(--pl-ink-3)', padding: '10px 0' }}>
        暂无正文内容
      </div>
    )
  }
  return <div className="pl-md" dangerouslySetInnerHTML={{ __html: html }} />
}

function SkillReferenceAccordion({
  skillId,
  reference,
}: {
  skillId: number
  reference: SkillReferenceDto
}) {
  const [open, setOpen] = useState(false)
  const [content, setContent] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleToggle = async () => {
    const next = !open
    setOpen(next)
    if (!next || content !== null || loading) return
    setLoading(true)
    setError('')
    try {
      const res = await fetchSkillReferenceContent(skillId, reference.id)
      setContent(res.contentMd || '')
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载参考文档失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="pl-ref-accordion">
      <button
        type="button"
        className="pl-ref-accordion-head"
        aria-expanded={open}
        onClick={() => void handleToggle()}
      >
        <BookOpen size={13.5} strokeWidth={1.8} style={{ color: 'var(--pl-ink-2)', flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {reference.name}
        </span>
        {reference.tokenEstimate ? (
          <span className="pl-tabular" style={{ fontSize: 11, color: 'var(--pl-ink-3)' }}>
            ~{reference.tokenEstimate}
          </span>
        ) : null}
        <ChevronDown
          size={14}
          strokeWidth={1.85}
          style={{
            color: 'var(--pl-ink-3)',
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 180ms ease',
            flexShrink: 0,
          }}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="ref-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            style={{ overflow: 'hidden' }}
          >
            <div className="pl-ref-accordion-body">
              {loading ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', fontSize: 12, color: 'var(--pl-ink-3)' }}>
                  <Spinner size="sm" color="currentColor" />
                  <span>读取参考文档…</span>
                </div>
              ) : error ? (
                <div style={{ fontSize: 12, color: 'var(--pl-danger)', padding: '6px 0' }}>{error}</div>
              ) : content !== null && content.trim() ? (
                <DarkroomMarkdown source={content} />
              ) : (
                <div style={{ fontSize: 12, color: 'var(--pl-ink-3)', padding: '6px 0' }}>
                  该参考文档暂无正文内容
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function SkillDetailDrawer({
  state,
  onClose,
  onSkillCreatedOrForked,
  onSkillDeleted,
  onFeedback,
}: SkillDetailDrawerProps) {
  const queryClient = useQueryClient()
  const isOpen = state.kind !== 'closed'
  const isCreate = state.kind === 'create'
  const activeSkillId = state.kind === 'detail' ? state.skillId : null
  const initialSummary = state.kind === 'detail' ? state.initialSummary : undefined

  const refFileInputRef = useRef<HTMLInputElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const hydratedKeyRef = useRef<string>('')
  const editVersionRef = useRef(0)
  const autoSaveTimerRef = useRef<number | null>(null)
  const syncWhisperTimerRef = useRef<number | null>(null)

  // Query detail & L3 references
  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: [...PERSONALIZATION_KEYS.skills, 'detail', activeSkillId],
    queryFn: () => fetchSkillDetail(activeSkillId!),
    enabled: activeSkillId != null,
    staleTime: 60 * 1000,
  })

  const effectiveSkill = detail ?? initialSummary
  const isOwned = isCreate ? true : Boolean(effectiveSkill?.isOwned)
  const canEdit = isCreate || isOwned

  const [name, setName] = useState('')
  const [skillType, setSkillType] = useState<SkillType>('STYLE')
  const [description, setDescription] = useState('')
  const [inputHint, setInputHint] = useState('')
  const [promptFragment, setPromptFragment] = useState('')
  const [contentMd, setContentMd] = useState('')
  const [refAssets, setRefAssets] = useState<SkillRefAsset[]>([])
  const [aspectRatio, setAspectRatio] = useState('')
  const [durationSec, setDurationSec] = useState<number | null>(null)
  const [defaultActive, setDefaultActive] = useState(false)

  const [dirty, setDirty] = useState(false)
  const [syncWhisper, setSyncWhisper] = useState('')
  const [formError, setFormError] = useState('')
  const [uploadingRef, setUploadingRef] = useState(false)
  const [assetPickerOpen, setAssetPickerOpen] = useState(false)
  const [mdTab, setMdTab] = useState<'edit' | 'preview'>('edit')
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const { data: references = [] } = useQuery({
    queryKey: [...PERSONALIZATION_KEYS.skills, 'references', activeSkillId],
    queryFn: () => fetchSkillReferences(activeSkillId!),
    enabled: activeSkillId != null && normalizeSkillType(effectiveSkill?.skillType ?? skillType) === 'WORKFLOW',
    staleTime: 5 * 60 * 1000,
  })

  const { data: libraryAssets = [], isLoading: libraryAssetsLoading } = useQuery({
    queryKey: PERSONALIZATION_KEYS.assets,
    queryFn: () => fetchLibraryAssets(),
    enabled: assetPickerOpen && canEdit,
    staleTime: 60 * 1000,
  })

  const imageLibraryAssets = useMemo(
    () => libraryAssets.filter((a) => !isVideoAsset(a) && !isAudioAsset(a)),
    [libraryAssets],
  )

  const flashWhisper = useCallback((msg: string) => {
    setSyncWhisper(msg)
    if (syncWhisperTimerRef.current != null) {
      window.clearTimeout(syncWhisperTimerRef.current)
    }
    syncWhisperTimerRef.current = window.setTimeout(() => {
      setSyncWhisper('')
      syncWhisperTimerRef.current = null
    }, 1800)
  }, [])

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current != null) window.clearTimeout(autoSaveTimerRef.current)
      if (syncWhisperTimerRef.current != null) window.clearTimeout(syncWhisperTimerRef.current)
    }
  }, [])

  // Reset / hydrate form when opening or switching skill
  useEffect(() => {
    if (state.kind === 'closed') {
      hydratedKeyRef.current = ''
      setDirty(false)
      setFormError('')
      setSyncWhisper('')
      setAssetPickerOpen(false)
      setConfirmDeleteOpen(false)
      setMdTab('edit')
      return
    }

    if (state.kind === 'create') {
      const key = `create:${state.initialType || 'STYLE'}`
      if (hydratedKeyRef.current === key) return
      hydratedKeyRef.current = key
      setName('')
      setSkillType(state.initialType || 'STYLE')
      setDescription('')
      setInputHint('')
      setPromptFragment('')
      setContentMd('')
      setRefAssets([])
      setAspectRatio('')
      setDurationSec(null)
      setDefaultActive(false)
      setDirty(false)
      setFormError('')
      setSyncWhisper('')
      setAssetPickerOpen(false)
      setConfirmDeleteOpen(false)
      setMdTab('edit')
      window.requestAnimationFrame(() => titleInputRef.current?.focus())
      return
    }

    const src: SkillDetailDto | SkillSummaryDto | undefined = detail ?? state.initialSummary
    if (!src) return
    const key = detail
      ? `detail:${detail.id}:${detail.updatedAt || ''}:full`
      : `summary:${src.id}`
    if (hydratedKeyRef.current === key) return
    const sameSkill =
      hydratedKeyRef.current.startsWith(`detail:${src.id}:`) ||
      hydratedKeyRef.current === `summary:${src.id}`
    if (dirty && sameSkill) {
      // Preserve in-progress edits; only backfill contentMd if upgrading from summary to detail
      if (detail && hydratedKeyRef.current === `summary:${src.id}`) {
        hydratedKeyRef.current = key
        setContentMd((prev) => (prev ? prev : detail.contentMd || ''))
      }
      return
    }
    hydratedKeyRef.current = key
    editVersionRef.current = 0

    setName(src.name || '')
    setSkillType(normalizeSkillType(src.skillType))
    setDescription(src.description || '')
    setInputHint(src.inputHint || '')
    setPromptFragment(src.promptFragment || '')
    if (detail) {
      setContentMd(detail.contentMd || '')
    } else {
      setContentMd('')
    }
    setRefAssets(Array.isArray(src.refAssets) ? src.refAssets.slice(0, MAX_REF_ASSETS) : [])
    setAspectRatio(src.defaultParams?.aspectRatio || '')
    setDurationSec(src.defaultParams?.durationSec ?? null)
    setDefaultActive(Boolean(src.isDefaultActive))
    setDirty(false)
    setFormError('')
    setAssetPickerOpen(false)
    setConfirmDeleteOpen(false)
    setMdTab('edit')
  }, [state, detail, dirty])

  const syncCaches = useCallback(
    (skillId?: number | null) => {
      void queryClient.invalidateQueries({ queryKey: PERSONALIZATION_KEYS.skills })
      void queryClient.invalidateQueries({ queryKey: PERSONALIZATION_KEYS.state })
      if (skillId != null) {
        void queryClient.invalidateQueries({
          queryKey: [...PERSONALIZATION_KEYS.skills, 'detail', skillId],
        })
      }
      void usePersonalizationStore.getState().refreshSkills()
    },
    [queryClient],
  )

  const buildPayload = useCallback(
    (overrides?: {
      name?: string
      skillType?: SkillType
      description?: string
      inputHint?: string
      promptFragment?: string
      contentMd?: string
      refAssets?: SkillRefAsset[]
      aspectRatio?: string
      durationSec?: number | null
      defaultActive?: boolean
    }): UpsertSkillRequest => {
      const nextName = (overrides?.name ?? name).trim()
      const nextType = overrides?.skillType ?? skillType
      const nextDesc = (overrides?.description ?? description).trim()
      const nextHint = (overrides?.inputHint ?? inputHint).trim()
      const nextPrompt = (overrides?.promptFragment ?? promptFragment).slice(0, MAX_PROMPT_CHARS)
      const nextMd = overrides?.contentMd ?? contentMd
      const nextRefs = (overrides?.refAssets ?? refAssets).slice(0, MAX_REF_ASSETS)
      const nextAspect = overrides?.aspectRatio ?? aspectRatio
      const nextDuration = overrides?.durationSec !== undefined ? overrides.durationSec : durationSec
      const nextCover =
        nextType === 'STYLE'
          ? nextRefs[0]
            ? resolvePersonalFileUrl(nextRefs[0].previewUrl || nextRefs[0].fileRef)
            : ''
          : detail?.coverUrl || ''

      return {
        name: nextName,
        skillType: nextType,
        description: nextDesc,
        inputHint: nextHint || nextDesc,
        promptFragment: nextType === 'STYLE' ? nextPrompt : '',
        contentMd: nextType === 'WORKFLOW' ? nextMd : '',
        coverUrl: nextType === 'STYLE' ? nextCover : nextCover || undefined,
        refAssets: nextType === 'STYLE' ? nextRefs : [],
        defaultParams:
          nextType === 'STYLE'
            ? buildDefaultParams(nextAspect, nextDuration, detail?.defaultParams)
            : null,
        ...(isCreate ? { defaultActive: overrides?.defaultActive ?? defaultActive } : {}),
      }
    },
    [
      name,
      skillType,
      description,
      inputHint,
      promptFragment,
      contentMd,
      refAssets,
      aspectRatio,
      durationSec,
      defaultActive,
      detail?.coverUrl,
      detail?.defaultParams,
      isCreate,
    ],
  )

  const createMutation = useMutation({
    mutationFn: (req: UpsertSkillRequest) => createSkill(req),
    onSuccess: (created) => {
      setDirty(false)
      setFormError('')
      syncCaches(created.id)
      onFeedback?.(`已创建技能「${created.name}」`)
      onSkillCreatedOrForked?.(created, 'create')
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : '创建失败，请重试')
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, req }: { id: number; req: UpsertSkillRequest; version: number }) =>
      updateSkill(id, req),
    onSuccess: (updated, vars) => {
      hydratedKeyRef.current = `detail:${updated.id}:${updated.updatedAt || ''}:full`
      if (vars.version === editVersionRef.current) {
        setDirty(false)
      }
      setFormError('')
      flashWhisper('已保存')
      syncCaches(updated.id)
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : '保存失败')
    },
  })

  const forkMutation = useMutation({
    mutationFn: (id: number) => forkSkill(id),
    onSuccess: (forked) => {
      setFormError('')
      syncCaches(forked.id)
      onFeedback?.(`已复制为个人技能「${forked.name}」`)
      onSkillCreatedOrForked?.(forked, 'fork')
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : '复制失败'
      setFormError(msg)
      onFeedback?.(msg, true)
    },
  })

  const toggleDefaultMutation = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      toggleSkillDefaultActive(id, active),
    onMutate: ({ active }) => {
      const prev = defaultActive
      setDefaultActive(active)
      setFormError('')
      return { prev }
    },
    onSuccess: (res) => {
      setDefaultActive(Boolean(res.isDefaultActive))
      flashWhisper(res.isDefaultActive ? '已设为默认' : '已取消默认')
      syncCaches(activeSkillId)
    },
    onError: (err, _vars, ctx) => {
      if (ctx) setDefaultActive(ctx.prev)
      const msg = err instanceof Error ? err.message : '最多同时启用 3 个默认技能'
      setFormError(msg)
      onFeedback?.(msg, true)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteSkill(id),
    onSuccess: (_res, deletedId) => {
      setConfirmDeleteOpen(false)
      setDirty(false)
      syncCaches(deletedId)
      onFeedback?.('已删除个人技能')
      onSkillDeleted?.(deletedId)
      onClose()
    },
    onError: (err) => {
      setConfirmDeleteOpen(false)
      const msg = err instanceof Error ? err.message : '删除失败'
      setFormError(msg)
      onFeedback?.(msg, true)
    },
  })

  const markDirty = useCallback(() => {
    editVersionRef.current += 1
    setDirty(true)
  }, [])

  const flushEditSave = useCallback(
    (overrides?: Parameters<typeof buildPayload>[0]) => {
      if (isCreate || !isOwned || activeSkillId == null) return
      if (autoSaveTimerRef.current != null) {
        window.clearTimeout(autoSaveTimerRef.current)
        autoSaveTimerRef.current = null
      }
      const nextName = (overrides?.name ?? name).trim()
      if (!nextName) {
        setFormError('技能名称不能为空')
        return
      }
      setFormError('')
      updateMutation.mutate({
        id: activeSkillId,
        req: buildPayload(overrides),
        version: editVersionRef.current,
      })
    },
    [isCreate, isOwned, activeSkillId, name, buildPayload, updateMutation],
  )

  const scheduleAutoSave = useCallback(() => {
    if (isCreate || !isOwned || activeSkillId == null) return
    if (autoSaveTimerRef.current != null) window.clearTimeout(autoSaveTimerRef.current)
    const snapVersion = editVersionRef.current
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null
      if (!name.trim()) return
      updateMutation.mutate({ id: activeSkillId, req: buildPayload(), version: snapVersion })
    }, 750)
  }, [isCreate, isOwned, activeSkillId, name, buildPayload, updateMutation])

  // Sync defaultActive from fresh detail when not mid-toggle
  useEffect(() => {
    if (isCreate || detail == null || toggleDefaultMutation.isPending) return
    setDefaultActive(Boolean(detail.isDefaultActive))
  }, [isCreate, detail, toggleDefaultMutation.isPending])

  // Trigger debounced auto-save when owned skill form becomes dirty
  useEffect(() => {
    if (!dirty || isCreate || !isOwned || activeSkillId == null) return
    scheduleAutoSave()
    return () => {
      if (autoSaveTimerRef.current != null) {
        window.clearTimeout(autoSaveTimerRef.current)
        autoSaveTimerRef.current = null
      }
    }
  }, [
    dirty,
    isCreate,
    isOwned,
    activeSkillId,
    name,
    skillType,
    description,
    inputHint,
    promptFragment,
    contentMd,
    refAssets,
    aspectRatio,
    durationSec,
    scheduleAutoSave,
  ])

  const handleClose = useCallback(() => {
    if (dirty && !isCreate && isOwned && activeSkillId != null && name.trim()) {
      flushEditSave()
    }
    onClose()
  }, [dirty, isCreate, isOwned, activeSkillId, name, flushEditSave, onClose])

  const handleCreateSubmit = useCallback(() => {
    if (!isCreate || createMutation.isPending) return
    if (!name.trim()) {
      setFormError('请填写技能名称')
      titleInputRef.current?.focus()
      return
    }
    setFormError('')
    createMutation.mutate(buildPayload())
  }, [isCreate, createMutation, name, buildPayload])

  // Keyboard shortcuts: Esc peels confirm modal -> asset picker -> drawer; Cmd/Ctrl+Enter commits
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (confirmDeleteOpen) setConfirmDeleteOpen(false)
        else if (assetPickerOpen) setAssetPickerOpen(false)
        else handleClose()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (isCreate) {
          e.preventDefault()
          handleCreateSubmit()
        } else if (isOwned && dirty) {
          e.preventDefault()
          flushEditSave()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    isOpen,
    confirmDeleteOpen,
    assetPickerOpen,
    handleClose,
    isCreate,
    handleCreateSubmit,
    isOwned,
    dirty,
    flushEditSave,
  ])

  const handleUploadRefFiles = async (files: FileList | null) => {
    if (!files || !files.length || !canEdit) return
    const remaining = MAX_REF_ASSETS - refAssets.length
    if (remaining <= 0) {
      setFormError(`最多绑定 ${MAX_REF_ASSETS} 张参考图`)
      return
    }
    const picked = Array.from(files).slice(0, remaining)
    setUploadingRef(true)
    setFormError('')
    const added: SkillRefAsset[] = []
    try {
      for (const file of picked) {
        if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
          setFormError('仅支持 PNG / JPG / WebP 图片')
          continue
        }
        if (file.size > MAX_REF_FILE_BYTES) {
          setFormError('单张参考图不能超过 10MB')
          continue
        }
        const uploaded = await uploadSkillRefImage(file)
        added.push({
          fileRef: uploaded.fileRef,
          previewUrl: uploaded.previewUrl,
          label: file.name.replace(/\.[^.]+$/, ''),
        })
      }
      if (added.length > 0) {
        const nextRefs = [...refAssets, ...added].slice(0, MAX_REF_ASSETS)
        setRefAssets(nextRefs)
        if (!isCreate && isOwned) {
          flushEditSave({ refAssets: nextRefs })
        } else {
          markDirty()
        }
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '参考图上传失败')
    } finally {
      setUploadingRef(false)
      if (refFileInputRef.current) refFileInputRef.current.value = ''
    }
  }

  const handleRemoveRef = (idx: number) => {
    const nextRefs = refAssets.filter((_, i) => i !== idx)
    setRefAssets(nextRefs)
    if (!isCreate && isOwned) {
      flushEditSave({ refAssets: nextRefs })
    } else {
      markDirty()
    }
  }

  const handleToggleLibraryAsset = (asset: LibraryAssetDto) => {
    const existsIdx = refAssets.findIndex(
      (r) => r.libraryAssetId === asset.id || r.fileRef === asset.fileRef,
    )
    let nextRefs: SkillRefAsset[]
    if (existsIdx >= 0) {
      nextRefs = refAssets.filter((_, i) => i !== existsIdx)
    } else {
      if (refAssets.length >= MAX_REF_ASSETS) {
        setFormError(`最多绑定 ${MAX_REF_ASSETS} 张参考图`)
        return
      }
      nextRefs = [
        ...refAssets,
        {
          fileRef: asset.fileRef,
          label: asset.name,
          libraryAssetId: asset.id,
          previewUrl: getLibraryAssetUrl(asset),
        },
      ]
    }
    setFormError('')
    setRefAssets(nextRefs)
    if (!isCreate && isOwned) {
      flushEditSave({ refAssets: nextRefs })
    } else {
      markDirty()
    }
  }

  const handleDefaultSwitch = () => {
    if (isCreate) {
      setDefaultActive((v) => !v)
      return
    }
    if (activeSkillId == null || toggleDefaultMutation.isPending) return
    toggleDefaultMutation.mutate({ id: activeSkillId, active: !defaultActive })
  }

  const effectiveType: SkillType = isCreate || isOwned
    ? skillType
    : normalizeSkillType(effectiveSkill?.skillType)

  const coverUrlForView =
    !canEdit && effectiveSkill?.coverUrl
      ? resolveMediaUrl(resolvePersonalFileUrl(effectiveSkill.coverUrl))
      : ''

  if (typeof document === 'undefined') return null

  return createPortal(
    <div className="pl-portal-root">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="pl-skill-drawer-backdrop"
            className="pl-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={handleClose}
          />
        )}

        {isOpen && (
          <motion.aside
            key="pl-skill-drawer"
            className="pl-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={isCreate ? '新建个人技能' : effectiveSkill?.name || '技能详情'}
              initial={{ x: 36, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 28, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="pl-drawer-head">
                {canEdit ? (
                  <input
                    ref={titleInputRef}
                    className="pl-drawer-title-input"
                    value={name}
                    maxLength={64}
                    placeholder={isCreate ? '输入技能名称…' : '技能名称'}
                    aria-label="技能名称"
                    onChange={(e) => {
                      setName(e.target.value)
                      markDirty()
                      if (formError) setFormError('')
                    }}
                  />
                ) : (
                  <h2 className="pl-drawer-title">{effectiveSkill?.name || '技能详情'}</h2>
                )}

                <div className="pl-section-right">
                  {(updateMutation.isPending || syncWhisper) && (
                    <span className="pl-sync-whisper">
                      {updateMutation.isPending ? '保存中…' : syncWhisper}
                    </span>
                  )}

                  <label className="pl-switch-label" style={{ cursor: 'pointer' }}>
                    <span>默认生效</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={defaultActive}
                      aria-label="设为默认生效技能"
                      disabled={toggleDefaultMutation.isPending}
                      className={`pl-switch is-sm ${defaultActive ? 'is-on' : ''}`}
                      onClick={handleDefaultSwitch}
                    >
                      <span className="pl-switch-thumb" />
                    </button>
                  </label>

                  <button
                    type="button"
                    className="pl-drawer-close"
                    aria-label="关闭抽屉"
                    onClick={handleClose}
                  >
                    <X size={15} strokeWidth={1.9} />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="pl-drawer-body">
                {!isCreate && detailLoading && !detail ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="pl-skel-line" style={{ width: '42%', height: 14 }} />
                    <div className="pl-skel-row" />
                    <div className="pl-skel-frame" style={{ aspectRatio: '16 / 7' }} />
                  </div>
                ) : (
                  <>
                    {/* Optional catalog cover preview */}
                    {coverUrlForView && (
                      <div className="pl-drawer-preview" style={{ maxHeight: 196 }}>
                        <img
                          src={coverUrlForView}
                          alt={effectiveSkill?.name || ''}
                          style={{ width: '100%', maxHeight: 196, objectFit: 'cover' }}
                        />
                      </div>
                    )}

                    {/* Type selector (STYLE | WORKFLOW) */}
                    <div className="pl-field">
                      <div className="pl-field-label">
                        <span>技能类型</span>
                        <span style={{ color: 'var(--pl-ink-3)' }}>
                          {effectiveType === 'STYLE'
                            ? '注入生图 / 生视频提示词与风格参考图'
                            : '由 Flow 导演按需调用的工作流方法论'}
                        </span>
                      </div>

                      {canEdit ? (
                        <div className="pl-scope-tabs" role="radiogroup" aria-label="技能类型" style={{ width: 'fit-content' }}>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={skillType === 'STYLE'}
                            className={`pl-scope-tab ${skillType === 'STYLE' ? 'is-active' : ''}`}
                            onClick={() => {
                              if (skillType === 'STYLE') return
                              setSkillType('STYLE')
                              markDirty()
                            }}
                          >
                            风格配方
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={skillType === 'WORKFLOW'}
                            className={`pl-scope-tab ${skillType === 'WORKFLOW' ? 'is-active' : ''}`}
                            onClick={() => {
                              if (skillType === 'WORKFLOW') return
                              setSkillType('WORKFLOW')
                              markDirty()
                            }}
                          >
                            导演技法
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5, color: 'var(--pl-ink-2)' }}>
                          <span>{effectiveType === 'STYLE' ? '风格配方' : '导演技法'}</span>
                          {effectiveSkill?.categoryName && (
                            <>
                              <span style={{ opacity: 0.35 }}>·</span>
                              <span style={{ color: 'var(--pl-ink-3)' }}>{effectiveSkill.categoryName}</span>
                            </>
                          )}
                          {effectiveSkill?.authorName && (
                            <>
                              <span style={{ opacity: 0.35 }}>·</span>
                              <span style={{ color: 'var(--pl-ink-3)' }}>{effectiveSkill.authorName}</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 1-line description / inputHint */}
                    <div className="pl-field">
                      <div className="pl-field-label">
                        <span>用途与触发提示</span>
                        {canEdit && (
                          <span className="pl-tabular">{description.length} / 160</span>
                        )}
                      </div>
                      {canEdit ? (
                        <input
                          className="pl-input"
                          value={description}
                          maxLength={160}
                          placeholder="一句话说明适用场景或 /触发意图（如：胶片冷青暗调、15秒强钩子拆镜）"
                          onChange={(e) => {
                            setDescription(e.target.value)
                            setInputHint(e.target.value)
                            markDirty()
                          }}
                        />
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {effectiveSkill?.description && (
                            <div style={{ fontSize: 13, color: 'var(--pl-ink-2)', lineHeight: 1.65 }}>
                              {effectiveSkill.description}
                            </div>
                          )}
                          {effectiveSkill?.inputHint &&
                            effectiveSkill.inputHint.trim() !== (effectiveSkill.description || '').trim() && (
                              <div
                                style={{
                                  padding: '9px 12px',
                                  borderRadius: 10,
                                  border: '1px solid var(--pl-bd-hair)',
                                  background: 'rgba(255, 255, 255, 0.03)',
                                  fontSize: 12.5,
                                  color: 'var(--pl-ink-2)',
                                  lineHeight: 1.6,
                                }}
                              >
                                <span style={{ color: 'var(--pl-ink-1)', fontWeight: 600, marginRight: 6 }}>
                                  试试这样说
                                </span>
                                {effectiveSkill.inputHint}
                              </div>
                            )}
                        </div>
                      )}
                    </div>

                    {/* Type-Adaptive Body: STYLE */}
                    {effectiveType === 'STYLE' ? (
                      <>
                        <div className="pl-field">
                          <div className="pl-field-label">
                            <span>风格提示词配方</span>
                            <span className="pl-tabular">
                              {promptFragment.length} / {MAX_PROMPT_CHARS}
                            </span>
                          </div>
                          {canEdit ? (
                            <textarea
                              className="pl-textarea"
                              value={promptFragment}
                              maxLength={MAX_PROMPT_CHARS}
                              rows={4}
                              placeholder="写下可复用的视觉光影、胶片质感、镜头语言或色彩约束（≤ 400 字）…"
                              onChange={(e) => {
                                setPromptFragment(e.target.value.slice(0, MAX_PROMPT_CHARS))
                                markDirty()
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                padding: '12px 14px',
                                borderRadius: 11,
                                border: '1px solid var(--pl-bd-hair)',
                                background: 'rgba(255, 255, 255, 0.025)',
                                fontSize: 13,
                                color: 'var(--pl-ink-2)',
                                lineHeight: 1.7,
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {promptFragment || '暂无风格提示词'}
                            </div>
                          )}
                        </div>

                        {/* 0-3 Reference Images */}
                        <div className="pl-field">
                          <div className="pl-field-label">
                            <span>风格参考图</span>
                            <span className="pl-tabular">
                              {refAssets.length} / {MAX_REF_ASSETS}
                            </span>
                          </div>

                          <div className="pl-ref-strip">
                            {refAssets.map((ref, idx) => {
                              const src = resolveRefThumbUrl(ref)
                              return (
                                <div key={`${ref.fileRef}-${idx}`} className="pl-ref-thumb" title={ref.label || ''}>
                                  {src ? <img src={src} alt={ref.label || ''} loading="lazy" /> : null}
                                  {canEdit && (
                                    <button
                                      type="button"
                                      className="pl-ref-thumb-rm"
                                      aria-label="移除参考图"
                                      onClick={() => handleRemoveRef(idx)}
                                    >
                                      <X size={11} strokeWidth={2.2} />
                                    </button>
                                  )}
                                </div>
                              )
                            })}

                            {canEdit && refAssets.length < MAX_REF_ASSETS && (
                              <>
                                <button
                                  type="button"
                                  className="pl-ref-add-btn"
                                  disabled={uploadingRef}
                                  onClick={() => refFileInputRef.current?.click()}
                                >
                                  {uploadingRef ? (
                                    <Spinner size="sm" color="currentColor" />
                                  ) : (
                                    <Upload size={14} strokeWidth={1.85} />
                                  )}
                                  <span>{uploadingRef ? '上传中' : '本地上传'}</span>
                                </button>

                                <button
                                  type="button"
                                  className="pl-ref-add-btn"
                                  style={
                                    assetPickerOpen
                                      ? { borderStyle: 'solid', borderColor: 'var(--pl-bd-strong)', color: 'var(--pl-ink-1)' }
                                      : undefined
                                  }
                                  onClick={() => setAssetPickerOpen((v) => !v)}
                                >
                                  <ImageIcon size={14} strokeWidth={1.85} />
                                  <span>常驻资产</span>
                                </button>
                              </>
                            )}

                            {!canEdit && refAssets.length === 0 && (
                              <span style={{ fontSize: 12, color: 'var(--pl-ink-3)' }}>未绑定参考图</span>
                            )}
                          </div>

                          <input
                            ref={refFileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            multiple
                            style={{ display: 'none' }}
                            onChange={(e) => void handleUploadRefFiles(e.target.files)}
                          />

                          {/* Inline Library Asset Picker (zero nested modal) */}
                          <AnimatePresence initial={false}>
                            {assetPickerOpen && canEdit && (
                              <motion.div
                                key="asset-picker"
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                style={{ overflow: 'hidden' }}
                              >
                                <div
                                  style={{
                                    marginTop: 6,
                                    padding: 12,
                                    borderRadius: 12,
                                    border: '1px solid var(--pl-bd-hair)',
                                    background: 'rgba(255, 255, 255, 0.025)',
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      marginBottom: 10,
                                      fontSize: 11.5,
                                      color: 'var(--pl-ink-3)',
                                    }}
                                  >
                                    <span>从常驻资产选取参考图（点击绑定 / 取消）</span>
                                    <button
                                      type="button"
                                      className="pl-ghost-btn"
                                      style={{ height: 22, padding: '0 6px', fontSize: 11 }}
                                      onClick={() => setAssetPickerOpen(false)}
                                    >
                                      收起
                                    </button>
                                  </div>

                                  {libraryAssetsLoading ? (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 0', fontSize: 12, color: 'var(--pl-ink-3)' }}>
                                      <Spinner size="sm" color="currentColor" />
                                      <span>读取常驻资产…</span>
                                    </div>
                                  ) : imageLibraryAssets.length === 0 ? (
                                    <div style={{ fontSize: 12, color: 'var(--pl-ink-3)', padding: '10px 0' }}>
                                      常驻资产库暂无图片素材，可直接点击上方「本地上传」
                                    </div>
                                  ) : (
                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                                        gap: 8,
                                        maxHeight: 186,
                                        overflowY: 'auto',
                                      }}
                                    >
                                      {imageLibraryAssets.map((asset) => {
                                        const picked = refAssets.some(
                                          (r) => r.libraryAssetId === asset.id || r.fileRef === asset.fileRef,
                                        )
                                        const thumb = resolveMediaUrl(getLibraryAssetUrl(asset))
                                        return (
                                          <button
                                            key={asset.id}
                                            type="button"
                                            title={asset.name}
                                            onClick={() => handleToggleLibraryAsset(asset)}
                                            style={{
                                              position: 'relative',
                                              aspectRatio: '1 / 1',
                                              borderRadius: 9,
                                              overflow: 'hidden',
                                              background: '#000',
                                              border: picked
                                                ? '1.5px solid #ffffff'
                                                : '1px solid rgba(255,255,255,0.1)',
                                              padding: 0,
                                            }}
                                          >
                                            {thumb && (
                                              <img
                                                src={thumb}
                                                alt={asset.name}
                                                loading="lazy"
                                                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                              />
                                            )}
                                            {picked && (
                                              <span
                                                style={{
                                                  position: 'absolute',
                                                  top: 4,
                                                  right: 4,
                                                  width: 18,
                                                  height: 18,
                                                  borderRadius: 999,
                                                  background: '#ffffff',
                                                  color: '#060606',
                                                  display: 'grid',
                                                  placeItems: 'center',
                                                }}
                                              >
                                                <Check size={11} strokeWidth={3} />
                                              </span>
                                            )}
                                          </button>
                                        )
                                      })}
                                    </div>
                                  )}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>

                        {/* Optional compact defaultParams (aspectRatio + durationSec) */}
                        <div className="pl-field">
                          <div className="pl-field-label">
                            <span>可选默认规格</span>
                            <span style={{ color: 'var(--pl-ink-3)' }}>缺省继承全局偏好</span>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 11.5, color: 'var(--pl-ink-3)', width: 48, flexShrink: 0 }}>
                                画幅
                              </span>
                              <div className="pl-pill-group">
                                {ASPECT_OPTIONS.map((opt) => {
                                  const active = aspectRatio === opt.value
                                  return (
                                    <button
                                      key={opt.value || 'auto'}
                                      type="button"
                                      disabled={!canEdit}
                                      className={`pl-pill pl-tabular ${active ? 'is-active' : ''}`}
                                      onClick={() => {
                                        if (!canEdit) return
                                        setAspectRatio(opt.value)
                                        if (!isCreate && isOwned) flushEditSave({ aspectRatio: opt.value })
                                        else markDirty()
                                      }}
                                    >
                                      {opt.label}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 11.5, color: 'var(--pl-ink-3)', width: 48, flexShrink: 0 }}>
                                时长
                              </span>
                              <div className="pl-pill-group">
                                {DURATION_OPTIONS.map((opt) => {
                                  const active = durationSec === opt.value
                                  return (
                                    <button
                                      key={opt.value == null ? 'auto' : String(opt.value)}
                                      type="button"
                                      disabled={!canEdit}
                                      className={`pl-pill pl-tabular ${active ? 'is-active' : ''}`}
                                      onClick={() => {
                                        if (!canEdit) return
                                        setDurationSec(opt.value)
                                        if (!isCreate && isOwned) flushEditSave({ durationSec: opt.value })
                                        else markDirty()
                                      }}
                                    >
                                      {opt.label}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      /* Type-Adaptive Body: WORKFLOW */
                      <>
                        <div className="pl-field">
                          <div className="pl-field-label">
                            <span>技法正文（Markdown）</span>
                            {canEdit && (
                              <div className="pl-scope-tabs" style={{ padding: 2 }}>
                                <button
                                  type="button"
                                  className={`pl-scope-tab ${mdTab === 'edit' ? 'is-active' : ''}`}
                                  style={{ height: 22, padding: '0 9px', fontSize: 11 }}
                                  onClick={() => setMdTab('edit')}
                                >
                                  编辑
                                </button>
                                <button
                                  type="button"
                                  className={`pl-scope-tab ${mdTab === 'preview' ? 'is-active' : ''}`}
                                  style={{ height: 22, padding: '0 9px', fontSize: 11 }}
                                  onClick={() => setMdTab('preview')}
                                >
                                  预览
                                </button>
                              </div>
                            )}
                          </div>

                          {canEdit && mdTab === 'edit' ? (
                            <textarea
                              className="pl-textarea is-mono"
                              value={contentMd}
                              rows={11}
                              placeholder={'# 导演技法\n\n写下拆镜原则、节奏控制或工作流步骤（供 Flow 导演按需调用）…'}
                              onChange={(e) => {
                                setContentMd(e.target.value)
                                markDirty()
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                padding: canEdit ? '12px 14px' : '2px 0',
                                borderRadius: canEdit ? 11 : 0,
                                border: canEdit ? '1px solid var(--pl-bd-hair)' : 'none',
                                background: canEdit ? 'rgba(255, 255, 255, 0.02)' : 'transparent',
                              }}
                            >
                              <DarkroomMarkdown source={contentMd} />
                            </div>
                          )}
                        </div>

                        {/* Expandable L3 references */}
                        {activeSkillId != null && references.length > 0 && (
                          <div className="pl-field">
                            <div className="pl-field-label">
                              <span>参考文档</span>
                              <span className="pl-tabular">{references.length}</span>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              {references.map((ref) => (
                                <SkillReferenceAccordion
                                  key={ref.id}
                                  skillId={activeSkillId}
                                  reference={ref}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {formError && (
                      <div style={{ fontSize: 12.5, color: 'var(--pl-danger)' }}>{formError}</div>
                    )}
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="pl-drawer-foot">
                {isCreate ? (
                  <>
                    <span style={{ fontSize: 11.5, color: 'var(--pl-ink-3)' }}>
                      画布输入框键入 / 即可召唤
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="pl-secondary-btn"
                        disabled={createMutation.isPending}
                        onClick={onClose}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        className="pl-primary-btn"
                        disabled={!name.trim() || createMutation.isPending}
                        onClick={handleCreateSubmit}
                      >
                        {createMutation.isPending && <Spinner size="sm" color="currentColor" />}
                        <span>{createMutation.isPending ? '创建中…' : '创建技能'}</span>
                      </button>
                    </div>
                  </>
                ) : isOwned ? (
                  <>
                    <button
                      type="button"
                      className="pl-danger-btn"
                      style={{ height: 32, padding: '0 12px', fontSize: 12 }}
                      disabled={deleteMutation.isPending}
                      onClick={() => setConfirmDeleteOpen(true)}
                    >
                      <Trash2 size={13} strokeWidth={1.9} />
                      <span>删除</span>
                    </button>

                    <button
                      type="button"
                      className="pl-secondary-btn"
                      style={{ height: 32, padding: '0 14px' }}
                      onClick={handleClose}
                    >
                      完成
                    </button>
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: 12, color: 'var(--pl-ink-3)' }}>
                      平台精选 · 只读模板
                    </span>
                    <button
                      type="button"
                      className="pl-primary-btn"
                      disabled={activeSkillId == null || forkMutation.isPending}
                      onClick={() => activeSkillId != null && forkMutation.mutate(activeSkillId)}
                    >
                      {forkMutation.isPending ? (
                        <Spinner size="sm" color="currentColor" />
                      ) : (
                        <Copy size={13.5} strokeWidth={2} />
                      )}
                      <span>{forkMutation.isPending ? '复制中…' : '复制为我的'}</span>
                    </button>
                  </>
                )}
              </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Monochrome Delete Confirm Modal (zero apple-ui / zero purple) */}
      <AnimatePresence>
        {confirmDeleteOpen && activeSkillId != null && (
          <motion.div
            key="pl-skill-delete-modal"
            className="pl-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => !deleteMutation.isPending && setConfirmDeleteOpen(false)}
          >
            <motion.div
              className="pl-modal"
              role="alertdialog"
              aria-modal="true"
              aria-label="确认删除个人技能"
              initial={{ scale: 0.96, y: 10, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.97, y: 6, opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 340 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="pl-modal-head">
                <span className="pl-modal-title">删除个人技能</span>
                <button
                  type="button"
                  className="pl-drawer-close"
                  aria-label="取消"
                  disabled={deleteMutation.isPending}
                  onClick={() => setConfirmDeleteOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
              <p className="pl-modal-desc">
                确认删除「{name || effectiveSkill?.name || '该技能'}」？删除后不可撤销，但不影响历史画布已生成的作品。
              </p>
              <div className="pl-modal-actions">
                <button
                  type="button"
                  className="pl-secondary-btn"
                  disabled={deleteMutation.isPending}
                  onClick={() => setConfirmDeleteOpen(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="pl-danger-btn"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(activeSkillId)}
                >
                  {deleteMutation.isPending ? (
                    <Spinner size="sm" color="currentColor" />
                  ) : (
                    <Trash2 size={13} strokeWidth={2} />
                  )}
                  <span>{deleteMutation.isPending ? '删除中…' : '确认删除'}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  )
}
