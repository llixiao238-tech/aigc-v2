import { api } from './client'
import { normalizeMediaUrl, type MediaUrlOptions } from '../lib/mediaUrl'

/* ============================ Canonical Types ============================ */

export type MemoryCategory = 'VISUAL' | 'DIRECTING' | 'AVOID'
export type SkillType = 'STYLE' | 'WORKFLOW'
export type AssetIpKind = 'CHARACTER' | 'STYLE' | 'SCENE' | 'PROP' | 'VOICE'

export interface PersonalizationProfile {
  enabled: boolean
  aestheticDna: string
  directorialVoice: string
  avoidanceRules: string
  preferredAspectRatio: string | null
  preferredImageModel: string | null
  preferredVideoModel: string | null
  preferredDurationSec: number | null
  activeSkillIds: string[]
  updatedAt?: string | null
}

export interface MemoryItem {
  id: number
  category: MemoryCategory
  content: string
  enabled: boolean
  pinned: boolean
  source: string
  sourceProjectId?: number | null
  createdAt?: string
  updatedAt?: string
}

export interface ActiveSkillLite {
  id: number
  externalId: string
  name: string
  skillType: SkillType
  isOwned: boolean
  coverUrl?: string | null
}

export interface PersonalizationStateDto {
  profile: PersonalizationProfile
  memories: MemoryItem[]
  activeSkills?: ActiveSkillLite[]
  stats?: {
    memoryCount?: number
    activeMemoryCount?: number
    personalSkillCount?: number
    personalAssetCount?: number
    estimatedTokens?: number
  }
}

export type UpdateProfileRequest = Partial<Omit<PersonalizationProfile, 'updatedAt'>>

export interface CreateMemoryRequest {
  category?: MemoryCategory
  content: string
  pinned?: boolean
  enabled?: boolean
  source?: 'MANUAL' | 'FLOW_TURN' | 'CANVAS_NODE' | string
  sourceProjectId?: number | null
}

export interface UpdateMemoryRequest {
  category?: MemoryCategory
  content?: string
  enabled?: boolean
  pinned?: boolean
}

export interface SkillRefAsset {
  fileRef: string
  label?: string
  libraryAssetId?: number | null
  previewUrl?: string
}

export interface SkillDefaultParams {
  aspectRatio?: string
  model?: string
  resolution?: string
  durationSec?: number
  appliesTo?: string
}

export interface SkillSummaryDto {
  id: number
  externalId: string
  name: string
  description?: string | null
  categoryId?: string | null
  categoryName?: string | null
  authorName?: string | null
  inputHint?: string | null
  coverUrl?: string | null
  refCount?: number
  tokenEstimate?: number
  skillType: SkillType
  promptFragment?: string | null
  refAssets?: SkillRefAsset[]
  defaultParams?: SkillDefaultParams | null
  isOwned: boolean
  isBuiltin: boolean
  isDefaultActive: boolean
  forkedFromId?: number | null
  updatedAt?: string | null
}

export interface SkillDetailDto extends SkillSummaryDto {
  authorAvatar?: string | null
  modelTags?: string | null
  contentMd?: string | null
  sourceUrl?: string | null
}

export interface SkillCategoryDto {
  id: string
  name: string
  count: number
}

export interface SkillReferenceDto {
  id: number
  name: string
  tokenEstimate?: number
  loaded?: boolean
}

export interface SkillListResponse {
  items: SkillSummaryDto[]
  total: number
  page: number
  size: number
}

export interface QuickSkillDto {
  id?: number
  externalId: string
  name: string
  categoryId?: string | null
  categoryName?: string | null
  description?: string | null
  inputHint?: string | null
  coverUrl?: string | null
  refCount?: number
  skillType?: SkillType | string | null
  isOwned?: boolean
  isDefaultActive?: boolean
}

export interface UpsertSkillRequest {
  name: string
  description?: string
  skillType: SkillType
  promptFragment?: string
  contentMd?: string
  inputHint?: string
  coverUrl?: string
  refAssets?: SkillRefAsset[]
  defaultParams?: SkillDefaultParams | null
  defaultActive?: boolean
}

export interface LibraryAssetDto {
  id: number
  scope?: string
  projectId?: number | null
  category?: string | null
  name: string
  fileRef: string
  tags?: string[] | string | null
  sourceLibraryAssetId?: number | null
  contentType?: string | null
  thumbnailRef?: string | null
  createdAt?: string | null
  ownerId?: number | null
  ipKind?: AssetIpKind | string | null
  description?: string | null
  pinned?: boolean | null
  sourceProjectId?: number | null
  metaJson?: string | null
}

export interface ArchiveFromRefRequest {
  fileRef: string
  name: string
  ipKind?: AssetIpKind
  description?: string
  tags?: string[]
  contentType?: string
  thumbnailRef?: string
  metaJson?: string
  sourceProjectId?: number | null
  pinned?: boolean
}

export interface UpdateLibraryAssetRequest {
  name?: string
  category?: string
  ipKind?: AssetIpKind
  description?: string
  tags?: string[]
  metaJson?: string
  pinned?: boolean
}

/* ============================ Query Keys & Defaults ============================ */

export const PERSONALIZATION_KEYS = {
  state: ['personalization-state'] as const,
  skills: ['personalization-skills'] as const,
  assets: ['personalization-assets'] as const,
}

export const EMPTY_PERSONALIZATION_PROFILE: PersonalizationProfile = {
  enabled: true,
  aestheticDna: '',
  directorialVoice: '',
  avoidanceRules: '',
  preferredAspectRatio: null,
  preferredImageModel: null,
  preferredVideoModel: null,
  preferredDurationSec: null,
  activeSkillIds: [],
  updatedAt: null,
}

/* ============================ Pure Normalization Helpers ============================ */

export function normalizeSkillType(raw?: string | null): SkillType {
  return String(raw || '').toUpperCase() === 'STYLE' ? 'STYLE' : 'WORKFLOW'
}

export function normalizeIpKind(
  asset: Pick<LibraryAssetDto, 'ipKind' | 'category' | 'contentType'>,
): AssetIpKind {
  const kind = String(asset.ipKind || '').toUpperCase()
  if (
    kind === 'CHARACTER' ||
    kind === 'STYLE' ||
    kind === 'SCENE' ||
    kind === 'PROP' ||
    kind === 'VOICE'
  ) {
    return kind
  }
  const ct = String(asset.contentType || '').toLowerCase()
  if (ct.startsWith('audio/')) return 'VOICE'
  const cat = String(asset.category || '').toUpperCase()
  if (cat === 'ROLE') return 'CHARACTER'
  if (cat === 'SCENE') return 'SCENE'
  if (cat === 'PROP') return 'PROP'
  if (cat === 'AUDIO') return 'VOICE'
  return 'STYLE'
}

export function ipKindToLegacyCategory(ipKind?: AssetIpKind): string {
  switch (ipKind) {
    case 'CHARACTER':
      return 'ROLE'
    case 'SCENE':
      return 'SCENE'
    case 'PROP':
      return 'PROP'
    case 'VOICE':
      return 'AUDIO'
    default:
      return 'OTHER'
  }
}

export function parseAssetTags(tags?: string[] | string | null): string[] {
  if (!tags) return []
  if (Array.isArray(tags)) {
    return tags.map((t) => String(t).trim()).filter(Boolean)
  }
  const trimmed = String(tags).trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) {
      return parsed.map((t) => String(t).trim()).filter(Boolean)
    }
  } catch {
    // fallback comma-separated
  }
  return trimmed
    .split(/[,，]/)
    .map((t) => t.trim())
    .filter(Boolean)
}

export function resolvePersonalFileUrl(raw?: string | null, opts?: MediaUrlOptions): string {
  return normalizeMediaUrl(raw, opts)
}

export function getLibraryAssetUrl(
  asset: Pick<LibraryAssetDto, 'fileRef' | 'thumbnailRef'>,
  opts?: MediaUrlOptions,
): string {
  return resolvePersonalFileUrl(asset.thumbnailRef || asset.fileRef, opts)
}

export function isVideoAsset(
  asset: Pick<LibraryAssetDto, 'contentType' | 'fileRef' | 'category'>,
): boolean {
  if (String(asset.contentType || '').toLowerCase().startsWith('video/')) return true
  if (String(asset.category || '').toUpperCase() === 'VIDEO') return true
  const ref = (asset.fileRef || '').split('?')[0].split('#')[0]
  return /\.(mp4|webm|mov|mkv|m4v)$/i.test(ref)
}

export function isAudioAsset(
  asset: Pick<LibraryAssetDto, 'contentType' | 'fileRef' | 'ipKind' | 'category'>,
): boolean {
  if (String(asset.contentType || '').toLowerCase().startsWith('audio/')) return true
  if (String(asset.ipKind || '').toUpperCase() === 'VOICE') return true
  if (String(asset.category || '').toUpperCase() === 'AUDIO') return true
  const ref = (asset.fileRef || '').split('?')[0].split('#')[0]
  return /\.(mp3|wav|m4a|ogg|aac|flac|opus)$/i.test(ref)
}

function normalizeProfile(raw?: Partial<PersonalizationProfile> | null): PersonalizationProfile {
  return {
    enabled: raw?.enabled ?? true,
    aestheticDna: raw?.aestheticDna ?? '',
    directorialVoice: raw?.directorialVoice ?? '',
    avoidanceRules: raw?.avoidanceRules ?? '',
    preferredAspectRatio: raw?.preferredAspectRatio ?? null,
    preferredImageModel: raw?.preferredImageModel ?? null,
    preferredVideoModel: raw?.preferredVideoModel ?? null,
    preferredDurationSec: raw?.preferredDurationSec ?? null,
    activeSkillIds: Array.isArray(raw?.activeSkillIds) ? raw.activeSkillIds : [],
    updatedAt: raw?.updatedAt ?? null,
  }
}

function normalizeSkillSummary<T extends SkillSummaryDto>(raw: T): T {
  return {
    ...raw,
    skillType: normalizeSkillType(raw.skillType),
    refAssets: Array.isArray(raw.refAssets) ? raw.refAssets : [],
    isOwned: Boolean(raw.isOwned),
    isBuiltin: raw.isBuiltin !== undefined ? Boolean(raw.isBuiltin) : !raw.isOwned,
    isDefaultActive: Boolean(raw.isDefaultActive),
  }
}

async function uploadMultipart<T>(path: string, file: File, fieldName = 'file'): Promise<T> {
  const token = localStorage.getItem('token')
  const formData = new FormData()
  formData.append(fieldName, file)
  const res = await fetch(path, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  })
  if (res.status === 401) {
    localStorage.removeItem('token')
    window.location.href = '/login'
    throw new Error('Unauthorized')
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }))
    throw new Error(err.message || err.error || '上传失败')
  }
  return res.json() as Promise<T>
}

/* ============================ Personalization Profile & Memory API ============================ */

export async function fetchPersonalizationState(): Promise<PersonalizationStateDto> {
  const res = await api<Partial<PersonalizationStateDto>>('/api/personalization')
  return {
    profile: normalizeProfile(res?.profile),
    memories: Array.isArray(res?.memories) ? res.memories : [],
    activeSkills: Array.isArray(res?.activeSkills) ? res.activeSkills : undefined,
    stats: res?.stats,
  }
}

export async function updatePersonalizationProfile(
  patch: UpdateProfileRequest,
): Promise<PersonalizationProfile> {
  const res = await api<PersonalizationProfile | { profile: PersonalizationProfile }>(
    '/api/personalization/profile',
    {
      method: 'PUT',
      body: JSON.stringify(patch),
    },
  )
  const raw = res && 'profile' in res && res.profile ? res.profile : (res as PersonalizationProfile)
  return normalizeProfile(raw)
}

export async function createMemoryItem(req: CreateMemoryRequest): Promise<MemoryItem> {
  return api<MemoryItem>('/api/personalization/memories', {
    method: 'POST',
    body: JSON.stringify({
      category: req.category ?? 'VISUAL',
      content: req.content.trim(),
      pinned: req.pinned ?? false,
      enabled: req.enabled ?? true,
      source: req.source ?? 'MANUAL',
      ...(req.sourceProjectId != null ? { sourceProjectId: req.sourceProjectId } : {}),
    }),
  })
}

export async function updateMemoryItem(
  id: number,
  patch: UpdateMemoryRequest,
): Promise<MemoryItem> {
  return api<MemoryItem>(`/api/personalization/memories/${id}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  })
}

export async function deleteMemoryItem(id: number): Promise<void> {
  await api(`/api/personalization/memories/${id}`, { method: 'DELETE' })
}

/* ============================ Skills API ============================ */

export async function fetchSkills(params?: {
  q?: string
  category?: string
  scope?: 'all' | 'mine' | 'catalog'
  skillType?: SkillType | ''
  defaultOnly?: boolean
  page?: number
  size?: number
}): Promise<SkillListResponse> {
  const qs = new URLSearchParams()
  if (params?.q) qs.set('q', params.q)
  if (params?.category) qs.set('category', params.category)
  if (params?.scope) qs.set('scope', params.scope)
  if (params?.skillType) qs.set('skillType', params.skillType)
  if (params?.defaultOnly) qs.set('defaultOnly', 'true')
  qs.set('page', String(params?.page ?? 0))
  qs.set('size', String(params?.size ?? 24))
  const res = await api<SkillListResponse>(`/api/skills?${qs.toString()}`)
  return {
    items: Array.isArray(res?.items) ? res.items.map(normalizeSkillSummary) : [],
    total: res?.total ?? 0,
    page: res?.page ?? 0,
    size: res?.size ?? (params?.size ?? 24),
  }
}

export async function fetchSkillCategories(): Promise<SkillCategoryDto[]> {
  const res = await api<SkillCategoryDto[]>('/api/skills/categories')
  return Array.isArray(res) ? res : []
}

export async function fetchSkillDetail(id: number): Promise<SkillDetailDto> {
  const res = await api<SkillDetailDto>(`/api/skills/${id}`)
  return normalizeSkillSummary(res)
}

export async function fetchSkillReferences(skillId: number): Promise<SkillReferenceDto[]> {
  const res = await api<SkillReferenceDto[]>(`/api/skills/${skillId}/references`)
  return Array.isArray(res) ? res : []
}

export async function fetchSkillReferenceContent(
  skillId: number,
  refId: number,
): Promise<{ contentMd: string; loaded?: boolean }> {
  return api<{ contentMd: string; loaded?: boolean }>(
    `/api/skills/${skillId}/references/${refId}`,
  )
}

export async function quickSearchSkills(params?: {
  q?: string
  types?: string
  size?: number
}): Promise<QuickSkillDto[]> {
  const qs = new URLSearchParams()
  if (params?.q) qs.set('q', params.q)
  if (params?.types) qs.set('types', params.types)
  if (params?.size != null) qs.set('size', String(params.size))
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const res = await api<QuickSkillDto[] | { items?: QuickSkillDto[] }>(
    `/api/skills/quick-search${suffix}`,
  )
  if (Array.isArray(res)) return res
  return Array.isArray(res?.items) ? res.items : []
}

export async function createSkill(req: UpsertSkillRequest): Promise<SkillDetailDto> {
  const res = await api<SkillDetailDto>('/api/skills', {
    method: 'POST',
    body: JSON.stringify(req),
  })
  return normalizeSkillSummary(res)
}

export async function updateSkill(
  id: number,
  req: Partial<UpsertSkillRequest>,
): Promise<SkillDetailDto> {
  const res = await api<SkillDetailDto>(`/api/skills/${id}`, {
    method: 'PUT',
    body: JSON.stringify(req),
  })
  return normalizeSkillSummary(res)
}

export async function forkSkill(id: number, name?: string): Promise<SkillDetailDto> {
  const res = await api<SkillDetailDto>(`/api/skills/${id}/fork`, {
    method: 'POST',
    body: JSON.stringify(name ? { name } : {}),
  })
  return normalizeSkillSummary(res)
}

export async function toggleSkillDefaultActive(
  id: number,
  active: boolean,
): Promise<{
  id: number
  externalId: string
  isDefaultActive: boolean
  activeSkillIds: string[]
}> {
  return api(`/api/skills/${id}/default-active`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  })
}

export async function deleteSkill(id: number): Promise<void> {
  await api(`/api/skills/${id}`, { method: 'DELETE' })
}

export async function uploadSkillRefImage(
  file: File,
): Promise<{ fileRef: string; previewUrl: string }> {
  return uploadMultipart<{ fileRef: string; previewUrl: string }>(
    '/api/skills/upload-ref',
    file,
    'file',
  )
}

/* ============================ Personal Assets / IP API ============================ */

export async function fetchLibraryAssets(params?: {
  ipKind?: AssetIpKind | ''
  category?: string
  tag?: string
  q?: string
  pinnedOnly?: boolean
  mineOnly?: boolean
}): Promise<LibraryAssetDto[]> {
  const qs = new URLSearchParams()
  if (params?.ipKind) qs.set('ipKind', params.ipKind)
  if (params?.category) qs.set('category', params.category)
  if (params?.tag) qs.set('tag', params.tag)
  if (params?.q) qs.set('q', params.q)
  if (params?.pinnedOnly) qs.set('pinnedOnly', 'true')
  if (params?.mineOnly) qs.set('mineOnly', 'true')
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const res = await api<
    LibraryAssetDto[] | { items?: LibraryAssetDto[]; data?: LibraryAssetDto[]; list?: LibraryAssetDto[] }
  >(`/api/library/assets${suffix}`)
  if (Array.isArray(res)) return res
  return res?.items || res?.data || res?.list || []
}

export async function uploadLibraryAsset(
  file: File,
  opts?: {
    name?: string
    ipKind?: AssetIpKind
    category?: string
    description?: string
    tags?: string[]
    pinned?: boolean
    metaJson?: string
  },
): Promise<LibraryAssetDto> {
  const qs = new URLSearchParams()
  const safeName = (opts?.name || file.name.replace(/\.[^.]+$/, '')).trim() || '未命名资产'
  qs.set('name', safeName)
  const ipKind = opts?.ipKind ?? (file.type.startsWith('audio/') ? 'VOICE' : 'STYLE')
  qs.set('ipKind', ipKind)
  qs.set('category', opts?.category || ipKindToLegacyCategory(ipKind))
  if (opts?.description) qs.set('description', opts.description)
  if (opts?.pinned != null) qs.set('pinned', String(opts.pinned))
  if (opts?.metaJson) qs.set('metaJson', opts.metaJson)
  if (opts?.tags?.length) {
    opts.tags
      .map((t) => t.trim())
      .filter(Boolean)
      .forEach((t) => qs.append('tags', t))
  }
  return uploadMultipart<LibraryAssetDto>(`/api/library/assets/upload?${qs.toString()}`, file, 'file')
}

export async function archiveAssetFromRef(
  req: ArchiveFromRefRequest,
): Promise<LibraryAssetDto> {
  return api<LibraryAssetDto>('/api/library/assets/from-ref', {
    method: 'POST',
    body: JSON.stringify(req),
  })
}

export async function updateLibraryAsset(
  id: number,
  patch: UpdateLibraryAssetRequest,
): Promise<LibraryAssetDto> {
  return api<LibraryAssetDto>(`/api/library/assets/${id}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  })
}

export async function toggleLibraryAssetPin(
  id: number,
  pinned: boolean,
): Promise<{ id: number; pinned: boolean }> {
  return api<{ id: number; pinned: boolean }>(`/api/library/assets/${id}/pin`, {
    method: 'PATCH',
    body: JSON.stringify({ pinned }),
  })
}

export async function deleteLibraryAsset(id: number): Promise<void> {
  await api(`/api/library/assets/${id}`, { method: 'DELETE' })
}
