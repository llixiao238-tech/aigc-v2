import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { CornerDownLeft, Pin, Trash2 } from 'lucide-react'
import { api } from '../../api/client'
import {
  createMemoryItem,
  deleteMemoryItem,
  EMPTY_PERSONALIZATION_PROFILE,
  fetchPersonalizationState,
  PERSONALIZATION_KEYS,
  updateMemoryItem,
  updatePersonalizationProfile,
  type MemoryCategory,
  type MemoryItem,
  type PersonalizationProfile,
  type PersonalizationStateDto,
  type UpdateProfileRequest,
} from '../../api/personalization'
import { usePersonalizationStore } from '../../stores/personalizationStore'
import { findModelCatalogItem, getModelsForTool } from '../workspace/modelCatalog'

/* ============================ Constants ============================ */

const ASPECT_RATIO_OPTIONS: Array<{ value: string | null; label: string }> = [
  { value: null, label: '不限' },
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

const MEMORY_CATEGORIES: Array<{ value: MemoryCategory; label: string }> = [
  { value: 'VISUAL', label: '视觉' },
  { value: 'DIRECTING', label: '运镜' },
  { value: 'AVOID', label: '禁忌' },
]

const CATEGORY_LABEL: Record<MemoryCategory, string> = {
  VISUAL: '视觉',
  DIRECTING: '运镜',
  AVOID: '禁忌',
}

const NEXT_CATEGORY: Record<MemoryCategory, MemoryCategory> = {
  VISUAL: 'DIRECTING',
  DIRECTING: 'AVOID',
  AVOID: 'VISUAL',
}

type TextProfileField = 'aestheticDna' | 'directorialVoice' | 'avoidanceRules'

interface StarterChip {
  id: string
  field: TextProfileField
  label: string
  value: string
}

const STARTER_CHIPS: StarterChip[] = [
  {
    id: 'aesthetic',
    field: 'aestheticDna',
    label: '胶片暗房低饱和暗调',
    value: '胶片暗房低饱和暗调',
  },
  {
    id: 'directing',
    field: 'directorialVoice',
    label: '克制中近景与静止凝视',
    value: '克制中近景与静止凝视',
  },
  {
    id: 'avoid',
    field: 'avoidanceRules',
    label: '禁用塑料HDR与荧光赛博',
    value: '禁用塑料HDR与荧光赛博',
  },
]

const DNA_ROWS: Array<{
  field: TextProfileField
  label: string
  maxLength: number
  placeholder: string
}> = [
  {
    field: 'aestheticDna',
    label: '视觉美学',
    maxLength: 160,
    placeholder: '色彩基调、光影质感、胶片颗粒或镜头氛围…',
  },
  {
    field: 'directorialVoice',
    label: '导演倾向',
    maxLength: 120,
    placeholder: '景别节奏、运镜习惯、叙事留白风格…',
  },
  {
    field: 'avoidanceRules',
    label: '创作禁忌',
    maxLength: 120,
    placeholder: '明确回避的画面元素、滤镜质感或套路…',
  },
]

const MEMORY_CAP = 30
const TEXT_DEBOUNCE_MS = 650
const UNDO_TIMEOUT_MS = 4000

interface AccountModelsResponse {
  platform?: Array<{ id: string; name?: string; modality?: string }>
  custom?: Array<{ modelId: string; displayName?: string; modality?: string }>
}

interface SelectableModelOption {
  id: string
  label: string
}

/* ============================ Helpers ============================ */

function buildSelectableModels(
  modality: 'IMAGE' | 'VIDEO',
  toolId: 'image.generate' | 'video.generate',
  accountModels?: AccountModelsResponse,
): SelectableModelOption[] {
  if (!accountModels) {
    return getModelsForTool(toolId)
      .filter((m) => Boolean(m.backendReady))
      .map((m) => ({ id: m.id, label: m.name }))
  }

  const seen = new Set<string>()
  const out: SelectableModelOption[] = []

  for (const pm of accountModels.platform ?? []) {
    const id = String(pm?.id || '').trim()
    if (!id || String(pm?.modality || '').toUpperCase() !== modality || seen.has(id)) continue
    seen.add(id)
    const label = findModelCatalogItem(id)?.name || pm.name?.trim() || id
    out.push({ id, label })
  }

  for (const cm of accountModels.custom ?? []) {
    const id = String(cm?.modelId || '').trim()
    if (!id || String(cm?.modality || '').toUpperCase() !== modality || seen.has(id)) continue
    seen.add(id)
    const display = cm.displayName?.trim() || id
    out.push({ id, label: `${display} · 自定义` })
  }

  return out
}

function sortMemories(list: MemoryItem[]): MemoryItem[] {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinDiff !== 0) return pinDiff
    const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0
    const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta
    return b.id - a.id
  })
}

/* ============================ Auto-Resize Textarea ============================ */

function AutoResizeTextarea({
  id,
  value,
  maxLength,
  placeholder,
  ariaLabel,
  onChange,
  onFocus,
  onBlur,
}: {
  id: string
  value: string
  maxLength: number
  placeholder: string
  ariaLabel: string
  onChange: (next: string) => void
  onFocus: () => void
  onBlur: () => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(34, el.scrollHeight)}px`
  }, [value])

  return (
    <textarea
      ref={ref}
      id={id}
      rows={1}
      className="pl-inline-textarea"
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      onFocus={onFocus}
      onBlur={onBlur}
    />
  )
}

/* ============================ Component ============================ */

export default function CreatorDnaSection({
  captureTriggerSeq,
}: {
  captureTriggerSeq: number
}) {
  const queryClient = useQueryClient()

  const captureInputRef = useRef<HTMLInputElement>(null)
  const syncTimerRef = useRef<number | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const fieldTimersRef = useRef<Partial<Record<TextProfileField, number>>>({})
  const dirtyFieldsRef = useRef<Set<TextProfileField>>(new Set())
  const focusedFieldRef = useRef<TextProfileField | null>(null)

  // Quiet inline sync whisper ('已同步' / '保存中…' / error text)
  const [whisper, setWhisper] = useState<{ text: string; isError?: boolean } | null>(null)

  // Local text drafts for 3 DNA fields (keeps typing silky smooth during optimistic auto-save)
  const [textDraft, setTextDraft] = useState<Record<TextProfileField, string>>({
    aestheticDna: '',
    directorialVoice: '',
    avoidanceRules: '',
  })
  const [focusedField, setFocusedField] = useState<TextProfileField | null>(null)

  // Memory capture bar state
  const [captureText, setCaptureText] = useState('')
  const [captureCategory, setCaptureCategory] = useState<MemoryCategory>('VISUAL')

  // Inline memory edit state
  const [editingMemoryId, setEditingMemoryId] = useState<number | null>(null)
  const [editingContent, setEditingContent] = useState('')
  const editingInputRef = useRef<HTMLInputElement>(null)

  // 4-second undo banner for deleted memory
  const [pendingUndo, setPendingUndo] = useState<MemoryItem | null>(null)

  const flashWhisper = useCallback((text: string, isError = false, durationMs = 1600) => {
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current)
    setWhisper({ text, isError })
    if (durationMs > 0) {
      syncTimerRef.current = window.setTimeout(() => {
        setWhisper(null)
        syncTimerRef.current = null
      }, durationMs)
    }
  }, [])

  // Query state
  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: PERSONALIZATION_KEYS.state,
    queryFn: fetchPersonalizationState,
  })

  const profile: PersonalizationProfile = data?.profile ?? EMPTY_PERSONALIZATION_PROFILE
  const memories = useMemo(() => sortMemories(data?.memories ?? []), [data?.memories])
  const enabledMemoryCount = useMemo(
    () => memories.filter((m) => m.enabled).length,
    [memories],
  )

  // Sync server text fields into local drafts without clobbering active typing
  useEffect(() => {
    if (!data?.profile) return
    setTextDraft((prev) => {
      let changed = false
      const next = { ...prev }
      for (const field of ['aestheticDna', 'directorialVoice', 'avoidanceRules'] as const) {
        if (focusedFieldRef.current === field || dirtyFieldsRef.current.has(field)) continue
        const serverVal = data.profile[field] ?? ''
        if (next[field] !== serverVal) {
          next[field] = serverVal
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [data?.profile])

  // Backend-active platform + user custom models (validated by PersonalizationService.validateModel)
  const { data: accountModels } = useQuery({
    queryKey: ['custom-models'],
    queryFn: () => api<AccountModelsResponse>('/api/account/custom-models'),
    staleTime: 5 * 60_000,
  })

  const imageModels = useMemo(
    () => buildSelectableModels('IMAGE', 'image.generate', accountModels),
    [accountModels],
  )
  const videoModels = useMemo(
    () => buildSelectableModels('VIDEO', 'video.generate', accountModels),
    [accountModels],
  )

  // Auto-focus inline memory capture bar when header "+ 记一条" CTA is clicked
  useEffect(() => {
    if (captureTriggerSeq <= 0) return
    const el = captureInputRef.current
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    window.requestAnimationFrame(() => el.focus())
  }, [captureTriggerSeq])

  // Auto-focus inline memory row editor when opened
  useEffect(() => {
    if (editingMemoryId == null) return
    window.requestAnimationFrame(() => {
      editingInputRef.current?.focus()
      editingInputRef.current?.select()
    })
  }, [editingMemoryId])

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current)
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
      for (const timer of Object.values(fieldTimersRef.current)) {
        if (timer) window.clearTimeout(timer)
      }
    }
  }, [])

  /* ============================ Mutations ============================ */

  const profileMutation = useMutation({
    mutationFn: (patch: UpdateProfileRequest) => updatePersonalizationProfile(patch),
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: PERSONALIZATION_KEYS.state })
      const prev = queryClient.getQueryData<PersonalizationStateDto>(PERSONALIZATION_KEYS.state)
      queryClient.setQueryData<PersonalizationStateDto>(PERSONALIZATION_KEYS.state, (cur) => ({
        profile: {
          ...(cur?.profile ?? EMPTY_PERSONALIZATION_PROFILE),
          ...patch,
        },
        memories: cur?.memories ?? [],
        activeSkills: cur?.activeSkills,
        stats: cur?.stats,
      }))
      return { prev }
    },
    onSuccess: (updatedProfile, patch) => {
      for (const field of ['aestheticDna', 'directorialVoice', 'avoidanceRules'] as const) {
        if (field in patch) dirtyFieldsRef.current.delete(field)
      }
      queryClient.setQueryData<PersonalizationStateDto>(PERSONALIZATION_KEYS.state, (cur) => ({
        profile: updatedProfile,
        memories: cur?.memories ?? [],
        activeSkills: cur?.activeSkills,
        stats: cur?.stats,
      }))
      flashWhisper('已同步')
      void usePersonalizationStore.getState().refreshAll()
    },
    onError: (err, patch, ctx) => {
      for (const field of ['aestheticDna', 'directorialVoice', 'avoidanceRules'] as const) {
        if (field in patch) dirtyFieldsRef.current.delete(field)
      }
      if (ctx?.prev) {
        queryClient.setQueryData(PERSONALIZATION_KEYS.state, ctx.prev)
      }
      flashWhisper(err instanceof Error ? err.message : '同步失败', true, 2800)
    },
  })

  const createMemoryMutation = useMutation({
    mutationFn: (payload: {
      content: string
      category: MemoryCategory
      pinned?: boolean
      enabled?: boolean
      source?: string
      sourceProjectId?: number | null
    }) => createMemoryItem(payload),
    onSuccess: (created) => {
      queryClient.setQueryData<PersonalizationStateDto>(PERSONALIZATION_KEYS.state, (cur) => ({
        profile: cur?.profile ?? EMPTY_PERSONALIZATION_PROFILE,
        memories: [created, ...(cur?.memories ?? []).filter((m) => m.id !== created.id)],
        activeSkills: cur?.activeSkills,
        stats: cur?.stats,
      }))
      flashWhisper('已同步')
      void usePersonalizationStore.getState().refreshAll()
    },
    onError: (err) => {
      flashWhisper(err instanceof Error ? err.message : '保存记忆失败', true, 2800)
    },
  })

  const updateMemoryMutation = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: number
      patch: Partial<Pick<MemoryItem, 'category' | 'content' | 'enabled' | 'pinned'>>
    }) => updateMemoryItem(id, patch),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: PERSONALIZATION_KEYS.state })
      const prev = queryClient.getQueryData<PersonalizationStateDto>(PERSONALIZATION_KEYS.state)
      queryClient.setQueryData<PersonalizationStateDto>(PERSONALIZATION_KEYS.state, (cur) => ({
        profile: cur?.profile ?? EMPTY_PERSONALIZATION_PROFILE,
        memories: (cur?.memories ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)),
        activeSkills: cur?.activeSkills,
        stats: cur?.stats,
      }))
      return { prev }
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<PersonalizationStateDto>(PERSONALIZATION_KEYS.state, (cur) => ({
        profile: cur?.profile ?? EMPTY_PERSONALIZATION_PROFILE,
        memories: (cur?.memories ?? []).map((m) => (m.id === updated.id ? updated : m)),
        activeSkills: cur?.activeSkills,
        stats: cur?.stats,
      }))
      flashWhisper('已同步')
      void usePersonalizationStore.getState().refreshAll()
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(PERSONALIZATION_KEYS.state, ctx.prev)
      }
      flashWhisper(err instanceof Error ? err.message : '更新失败', true, 2800)
    },
  })

  const deleteMemoryMutation = useMutation({
    mutationFn: (item: MemoryItem) => deleteMemoryItem(item.id),
    onMutate: async (item) => {
      await queryClient.cancelQueries({ queryKey: PERSONALIZATION_KEYS.state })
      const prev = queryClient.getQueryData<PersonalizationStateDto>(PERSONALIZATION_KEYS.state)
      queryClient.setQueryData<PersonalizationStateDto>(PERSONALIZATION_KEYS.state, (cur) => ({
        profile: cur?.profile ?? EMPTY_PERSONALIZATION_PROFILE,
        memories: (cur?.memories ?? []).filter((m) => m.id !== item.id),
        activeSkills: cur?.activeSkills,
        stats: cur?.stats,
      }))
      return { prev }
    },
    onSuccess: (_res, item) => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
      setPendingUndo(item)
      undoTimerRef.current = window.setTimeout(() => {
        setPendingUndo(null)
        undoTimerRef.current = null
      }, UNDO_TIMEOUT_MS)
      void usePersonalizationStore.getState().refreshAll()
    },
    onError: (err, _item, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(PERSONALIZATION_KEYS.state, ctx.prev)
      }
      flashWhisper(err instanceof Error ? err.message : '删除失败', true, 2800)
    },
  })

  /* ============================ Handlers ============================ */

  const commitTextField = useCallback(
    (field: TextProfileField, nextRaw: string) => {
      const existingTimer = fieldTimersRef.current[field]
      if (existingTimer) {
        window.clearTimeout(existingTimer)
        delete fieldTimersRef.current[field]
      }
      const trimmed = nextRaw.trim()
      const currentSaved = (profile[field] ?? '').trim()
      if (trimmed === currentSaved) {
        dirtyFieldsRef.current.delete(field)
        return
      }
      profileMutation.mutate({ [field]: trimmed })
    },
    [profile, profileMutation],
  )

  const handleTextChange = (field: TextProfileField, value: string) => {
    dirtyFieldsRef.current.add(field)
    setTextDraft((prev) => ({ ...prev, [field]: value }))
    const existingTimer = fieldTimersRef.current[field]
    if (existingTimer) window.clearTimeout(existingTimer)
    fieldTimersRef.current[field] = window.setTimeout(() => {
      delete fieldTimersRef.current[field]
      commitTextField(field, value)
    }, TEXT_DEBOUNCE_MS)
  }

  const handleTextBlur = (field: TextProfileField) => {
    focusedFieldRef.current = null
    setFocusedField(null)
    commitTextField(field, textDraft[field])
  }

  const handleApplyStarterChip = (chip: StarterChip) => {
    dirtyFieldsRef.current.add(chip.field)
    setTextDraft((prev) => ({ ...prev, [chip.field]: chip.value }))
    profileMutation.mutate({ [chip.field]: chip.value })
  }

  const handleCaptureSubmit = () => {
    const clean = captureText.trim()
    if (!clean || createMemoryMutation.isPending) return
    if (memories.length >= MEMORY_CAP) {
      flashWhisper(`记忆已达上限 ${MEMORY_CAP} 条，请先清理旧条目`, true, 2600)
      return
    }
    setCaptureText('')
    createMemoryMutation.mutate({
      content: clean,
      category: captureCategory,
      source: 'MANUAL',
    })
  }

  const handleCaptureKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      handleCaptureSubmit()
    } else if (e.key === 'Escape') {
      e.currentTarget.blur()
    }
  }

  const startEditMemory = (item: MemoryItem) => {
    setEditingMemoryId(item.id)
    setEditingContent(item.content)
  }

  const cancelEditMemory = () => {
    setEditingMemoryId(null)
    setEditingContent('')
  }

  const commitEditMemory = (item: MemoryItem) => {
    const clean = editingContent.trim()
    setEditingMemoryId(null)
    setEditingContent('')
    if (!clean || clean === item.content.trim()) return
    updateMemoryMutation.mutate({ id: item.id, patch: { content: clean } })
  }

  const handleUndoDelete = useCallback(() => {
    if (!pendingUndo) return
    const target = pendingUndo
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    setPendingUndo(null)
    createMemoryMutation.mutate({
      content: target.content,
      category: target.category,
      pinned: target.pinned,
      enabled: target.enabled,
      source: target.source || 'MANUAL',
      sourceProjectId: target.sourceProjectId ?? null,
    })
  }, [pendingUndo, createMemoryMutation])

  // Allow Ctrl+Z / Cmd+Z to trigger memory delete undo while undo pill is open
  useEffect(() => {
    if (!pendingUndo) return
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        handleUndoDelete()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingUndo, handleUndoDelete])

  // Cold-start starter chips (only shown when aestheticDna & memories are empty)
  const visibleStarterChips = useMemo(() => {
    if (textDraft.aestheticDna.trim() || memories.length > 0) return []
    return STARTER_CHIPS.filter((chip) => !textDraft[chip.field].trim())
  }, [textDraft, memories.length])

  const selectedImageModelInCatalog = useMemo(
    () =>
      !profile.preferredImageModel ||
      imageModels.some((m) => m.id === profile.preferredImageModel),
    [imageModels, profile.preferredImageModel],
  )

  const selectedVideoModelInCatalog = useMemo(
    () =>
      !profile.preferredVideoModel ||
      videoModels.some((m) => m.id === profile.preferredVideoModel),
    [videoModels, profile.preferredVideoModel],
  )

  /* ============================ Loading / Error ============================ */

  if (isLoading && !data) {
    return (
      <div className="pl-editorial" aria-busy="true" aria-label="正在加载品味与记忆">
        <div className="pl-section">
          <div className="pl-skel-line" style={{ width: 92, height: 15 }} />
          <div className="pl-skel-row" />
          <div className="pl-skel-row" />
          <div className="pl-skel-row" />
        </div>
        <div className="pl-section">
          <div className="pl-skel-line" style={{ width: 92, height: 15 }} />
          <div className="pl-skel-row" />
          <div className="pl-skel-row" />
        </div>
      </div>
    )
  }

  if (isError && !data) {
    return (
      <div className="pl-editorial">
        <div className="pl-empty">
          <div className="pl-empty-title">暂时无法加载品味与记忆</div>
          <div className="pl-empty-sub">请检查连接状态后重试</div>
          <div className="pl-empty-actions">
            <button type="button" className="pl-secondary-btn" onClick={() => void refetch()}>
              重新加载
            </button>
          </div>
        </div>
      </div>
    )
  }

  /* ============================ Render ============================ */

  return (
    <div className="pl-editorial">
      {/* ==================== Section 1: 创作底色 ==================== */}
      <section className="pl-section" aria-labelledby="pl-dna-heading">
        <div className="pl-section-head">
          <div className="pl-section-title-group">
            <h2 id="pl-dna-heading" className="pl-section-title">
              创作底色
            </h2>
            <span className="pl-section-sub">跨画布缺省基调，单画布可随时静音</span>
          </div>

          <div className="pl-section-right">
            {whisper && (
              <span
                className="pl-sync-whisper"
                role="status"
                aria-live="polite"
                style={whisper.isError ? { color: 'var(--pl-danger)' } : undefined}
              >
                {whisper.text}
              </span>
            )}
            <label className="pl-switch-label" htmlFor="pl-dna-enabled-switch">
              <span>默认生效</span>
              <button
                id="pl-dna-enabled-switch"
                type="button"
                role="switch"
                aria-checked={profile.enabled}
                className={`pl-switch ${profile.enabled ? 'is-on' : ''}`}
                onClick={() => profileMutation.mutate({ enabled: !profile.enabled })}
              >
                <span className="pl-switch-thumb" />
              </button>
            </label>
          </div>
        </div>

        <div className={`pl-spec-list ${profile.enabled ? '' : 'is-muted'}`}>
          {DNA_ROWS.map((row) => {
            const val = textDraft[row.field]
            const isFocused = focusedField === row.field
            const showCount = isFocused || val.length >= Math.floor(row.maxLength * 0.8)
            return (
              <div key={row.field} className="pl-spec-row">
                <label className="pl-spec-label" htmlFor={`pl-dna-${row.field}`}>
                  {row.label}
                </label>
                <div className="pl-spec-control">
                  <AutoResizeTextarea
                    id={`pl-dna-${row.field}`}
                    value={val}
                    maxLength={row.maxLength}
                    placeholder={row.placeholder}
                    ariaLabel={row.label}
                    onChange={(next) => handleTextChange(row.field, next)}
                    onFocus={() => {
                      focusedFieldRef.current = row.field
                      setFocusedField(row.field)
                    }}
                    onBlur={() => handleTextBlur(row.field)}
                  />
                  {showCount && (
                    <span className="pl-char-hint pl-tabular">
                      {val.length}/{row.maxLength}
                    </span>
                  )}
                </div>
              </div>
            )
          })}

          {/* 默认规格条 */}
          <div className="pl-defaults-grid">
            <div className="pl-defaults-row">
              <span className="pl-spec-label" style={{ paddingTop: 0 }}>
                画面比例
              </span>
              <div className="pl-pill-group" role="group" aria-label="默认画面比例">
                {ASPECT_RATIO_OPTIONS.map((opt) => {
                  const isActive = (profile.preferredAspectRatio ?? null) === opt.value
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      className={`pl-pill ${isActive ? 'is-active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() =>
                        profileMutation.mutate({ preferredAspectRatio: opt.value })
                      }
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="pl-defaults-row">
              <span className="pl-spec-label" style={{ paddingTop: 0 }}>
                默认模型
              </span>
              <div className="pl-model-selects">
                <select
                  className="pl-select"
                  aria-label="默认生图模型"
                  value={profile.preferredImageModel ?? ''}
                  onChange={(e) =>
                    profileMutation.mutate({
                      preferredImageModel: e.target.value || null,
                    })
                  }
                >
                  <option value="">生图模型 · 跟随系统</option>
                  {!selectedImageModelInCatalog && profile.preferredImageModel && (
                    <option value={profile.preferredImageModel}>
                      {profile.preferredImageModel}
                    </option>
                  )}
                  {imageModels.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.label}
                    </option>
                  ))}
                </select>

                <select
                  className="pl-select"
                  aria-label="默认生视频模型"
                  value={profile.preferredVideoModel ?? ''}
                  onChange={(e) =>
                    profileMutation.mutate({
                      preferredVideoModel: e.target.value || null,
                    })
                  }
                >
                  <option value="">生视频模型 · 跟随系统</option>
                  {!selectedVideoModelInCatalog && profile.preferredVideoModel && (
                    <option value={profile.preferredVideoModel}>
                      {profile.preferredVideoModel}
                    </option>
                  )}
                  {videoModels.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pl-defaults-row">
              <span className="pl-spec-label" style={{ paddingTop: 0 }}>
                视频时长
              </span>
              <div className="pl-pill-group" role="group" aria-label="默认视频时长">
                {DURATION_OPTIONS.map((opt) => {
                  const isActive = (profile.preferredDurationSec ?? null) === opt.value
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      className={`pl-pill ${isActive ? 'is-active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() =>
                        profileMutation.mutate({ preferredDurationSec: opt.value })
                      }
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* 冷启动单色一键灵感胶囊 */}
        {visibleStarterChips.length > 0 && (
          <div className="pl-starter-row" aria-label="快速起步建议">
            <span className="pl-starter-label">快速起步</span>
            {visibleStarterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="pl-starter-chip"
                onClick={() => handleApplyStarterChip(chip)}
              >
                <span>{chip.label}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* ==================== Section 2: 创作记忆 ==================== */}
      <section className="pl-section" aria-labelledby="pl-memory-heading">
        <div className="pl-section-head">
          <div className="pl-section-title-group">
            <h2 id="pl-memory-heading" className="pl-section-title">
              创作记忆
            </h2>
            {memories.length > 0 && (
              <span className="pl-section-sub pl-tabular">
                {enabledMemoryCount}/{memories.length} 生效
                {memories.length >= 25 ? ` · 上限 ${MEMORY_CAP}` : ''}
              </span>
            )}
          </div>
        </div>

        {/* 行内一行快速记录条 */}
        <div className="pl-capture-bar">
          <input
            ref={captureInputRef}
            type="text"
            className="pl-capture-input"
            maxLength={120}
            value={captureText}
            placeholder="输入一条想让 Flow 记住的创作偏好，回车即存…"
            aria-label="新增创作记忆"
            onChange={(e) => setCaptureText(e.target.value)}
            onKeyDown={handleCaptureKeyDown}
          />

          <div className="pl-capture-cats" role="group" aria-label="记忆分类">
            {MEMORY_CATEGORIES.map((cat) => (
              <button
                key={cat.value}
                type="button"
                className={`pl-capture-cat ${captureCategory === cat.value ? 'is-active' : ''}`}
                aria-pressed={captureCategory === cat.value}
                onClick={() => setCaptureCategory(cat.value)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {captureText.trim().length > 0 && (
            <button
              type="button"
              className="pl-ghost-btn"
              aria-label="保存记忆"
              disabled={createMemoryMutation.isPending}
              onClick={handleCaptureSubmit}
              style={{ height: 26, padding: '0 8px' }}
            >
              <CornerDownLeft size={13} strokeWidth={1.85} />
            </button>
          )}
        </div>

        {/* 可编辑记忆清单 */}
        {memories.length === 0 ? (
          <div className="pl-section-sub" style={{ padding: '4px 2px' }}>
            暂无单条记忆，可直接在上栏输入，或在画布对话记录中一键「记为偏好」
          </div>
        ) : (
          <div className="pl-memory-list" role="list" aria-label="已保存的创作记忆">
            {memories.map((item) => {
              const isEditing = editingMemoryId === item.id
              return (
                <div
                  key={item.id}
                  role="listitem"
                  className={`pl-memory-row ${item.enabled ? '' : 'is-disabled'}`}
                >
                  <button
                    type="button"
                    className="pl-memory-cat"
                    title="点击切换分类"
                    aria-label={`当前分类：${CATEGORY_LABEL[item.category] ?? '视觉'}，点击切换`}
                    onClick={() =>
                      updateMemoryMutation.mutate({
                        id: item.id,
                        patch: { category: NEXT_CATEGORY[item.category] ?? 'VISUAL' },
                      })
                    }
                  >
                    {CATEGORY_LABEL[item.category] ?? '视觉'}
                  </button>

                  {isEditing ? (
                    <input
                      ref={editingInputRef}
                      type="text"
                      className="pl-memory-edit-input"
                      maxLength={120}
                      value={editingContent}
                      aria-label="编辑记忆内容"
                      onChange={(e) => setEditingContent(e.target.value)}
                      onBlur={() => commitEditMemory(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault()
                          commitEditMemory(item)
                        } else if (e.key === 'Escape') {
                          e.preventDefault()
                          cancelEditMemory()
                        }
                      }}
                    />
                  ) : (
                    <span
                      className="pl-memory-content"
                      role="button"
                      tabIndex={0}
                      title="点击编辑"
                      onClick={() => startEditMemory(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          startEditMemory(item)
                        }
                      }}
                    >
                      {item.content}
                    </span>
                  )}

                  <div className="pl-memory-actions">
                    <button
                      type="button"
                      className={`pl-memory-act-btn ${item.pinned ? 'is-pinned' : ''}`}
                      title={item.pinned ? '取消置顶' : '优先置顶'}
                      aria-label={item.pinned ? '取消置顶' : '优先置顶'}
                      aria-pressed={item.pinned}
                      onClick={() =>
                        updateMemoryMutation.mutate({
                          id: item.id,
                          patch: { pinned: !item.pinned },
                        })
                      }
                    >
                      <Pin size={13.5} strokeWidth={1.8} />
                    </button>

                    <button
                      type="button"
                      className="pl-memory-act-btn is-danger"
                      title="遗忘"
                      aria-label="遗忘这条记忆"
                      onClick={() => deleteMemoryMutation.mutate(item)}
                    >
                      <Trash2 size={13.5} strokeWidth={1.8} />
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.enabled}
                      aria-label={item.enabled ? '停用记忆' : '启用记忆'}
                      className={`pl-switch is-sm ${item.enabled ? 'is-on' : ''}`}
                      onClick={() =>
                        updateMemoryMutation.mutate({
                          id: item.id,
                          patch: { enabled: !item.enabled },
                        })
                      }
                    >
                      <span className="pl-switch-thumb" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* ==================== 4s Monochrome Undo Pill ==================== */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="pl-portal-root">
            <AnimatePresence>
              {pendingUndo && (
                <motion.div
                  key={`undo-${pendingUndo.id}`}
                  className="pl-undo-pill"
                  role="status"
                  aria-live="polite"
                  initial={{ opacity: 0, y: 10, x: '-50%' }}
                  animate={{ opacity: 1, y: 0, x: '-50%' }}
                  exit={{ opacity: 0, y: 8, x: '-50%' }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                >
                  <span>已遗忘</span>
                  <button
                    type="button"
                    className="pl-undo-btn"
                    onClick={handleUndoDelete}
                  >
                    撤销
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>,
          document.body,
        )}
    </div>
  )
}
