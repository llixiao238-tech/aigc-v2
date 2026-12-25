import { create } from 'zustand'
import {
  createMemoryItem,
  fetchLibraryAssets,
  fetchPersonalizationState,
  fetchSkills,
  type LibraryAssetDto,
  type MemoryCategory,
  type MemoryItem,
  type PersonalizationProfile,
  type SkillSummaryDto,
} from '../api/personalization'

const MUTED_STORAGE_KEY = 'flow_personalization_muted_v1'

function loadMutedMap(): Record<number, boolean> {
  try {
    const raw = window.localStorage.getItem(MUTED_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const out: Record<number, boolean> = {}
    for (const [k, v] of Object.entries(parsed || {})) {
      const id = Number(k)
      if (Number.isFinite(id) && v === true) out[id] = true
    }
    return out
  } catch {
    return {}
  }
}

function saveMutedMap(map: Record<number, boolean>): void {
  try {
    window.localStorage.setItem(MUTED_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore storage quota errors
  }
}

interface PersonalizationStoreState {
  loaded: boolean
  loading: boolean
  profile: PersonalizationProfile | null
  memories: MemoryItem[]
  personalAssets: LibraryAssetDto[]
  personalSkills: SkillSummaryDto[]
  mutedByProject: Record<number, boolean>

  ensureLoaded: () => Promise<void>
  refreshAll: () => Promise<void>
  refreshAssets: () => Promise<void>
  refreshSkills: () => Promise<void>
  isProjectMuted: (projectId: number | null | undefined) => boolean
  setProjectMuted: (projectId: number, muted: boolean) => void
  quickCaptureMemory: (
    content: string,
    projectId?: number | null,
    category?: MemoryCategory,
  ) => Promise<MemoryItem | null>
}

let inFlightEnsure: Promise<void> | null = null

export const usePersonalizationStore = create<PersonalizationStoreState>((set, get) => ({
  loaded: false,
  loading: false,
  profile: null,
  memories: [],
  personalAssets: [],
  personalSkills: [],
  mutedByProject: typeof window !== 'undefined' ? loadMutedMap() : {},

  ensureLoaded: async () => {
    if (get().loaded) return
    if (inFlightEnsure) return inFlightEnsure
    inFlightEnsure = get()
      .refreshAll()
      .finally(() => {
        inFlightEnsure = null
      })
    return inFlightEnsure
  },

  refreshAll: async () => {
    set({ loading: true })
    try {
      const [stateRes, skillsRes, assetsRes] = await Promise.allSettled([
        fetchPersonalizationState(),
        fetchSkills({ scope: 'mine', page: 0, size: 60 }),
        fetchLibraryAssets(),
      ])
      set((cur) => ({
        loaded: true,
        loading: false,
        profile: stateRes.status === 'fulfilled' ? stateRes.value.profile : cur.profile,
        memories: stateRes.status === 'fulfilled' ? stateRes.value.memories : cur.memories,
        personalSkills:
          skillsRes.status === 'fulfilled' ? skillsRes.value.items : cur.personalSkills,
        personalAssets:
          assetsRes.status === 'fulfilled' ? assetsRes.value : cur.personalAssets,
      }))
    } catch {
      set({ loaded: true, loading: false })
    }
  },

  refreshAssets: async () => {
    try {
      const assets = await fetchLibraryAssets()
      set({ personalAssets: assets, loaded: true })
    } catch {
      // keep existing cache on transient failure
    }
  },

  refreshSkills: async () => {
    try {
      const [skillsRes, stateRes] = await Promise.allSettled([
        fetchSkills({ scope: 'mine', page: 0, size: 60 }),
        fetchPersonalizationState(),
      ])
      set((cur) => ({
        personalSkills:
          skillsRes.status === 'fulfilled' ? skillsRes.value.items : cur.personalSkills,
        profile: stateRes.status === 'fulfilled' ? stateRes.value.profile : cur.profile,
        loaded: true,
      }))
    } catch {
      // keep existing cache on transient failure
    }
  },

  isProjectMuted: (projectId) => {
    if (projectId == null) return false
    return Boolean(get().mutedByProject[projectId])
  },

  setProjectMuted: (projectId, muted) => {
    set((cur) => {
      const next = { ...cur.mutedByProject }
      if (muted) next[projectId] = true
      else delete next[projectId]
      saveMutedMap(next)
      return { mutedByProject: next }
    })
  },

  quickCaptureMemory: async (content, projectId = null, category = 'VISUAL') => {
    const clean = content.trim()
    if (!clean) return null
    try {
      const created = await createMemoryItem({
        content: clean,
        category,
        source: projectId != null ? 'FLOW_TURN' : 'MANUAL',
        sourceProjectId: projectId,
      })
      set((cur) => ({
        memories: [created, ...cur.memories.filter((m) => m.id !== created.id)],
        loaded: true,
      }))
      return created
    } catch {
      return null
    }
  },
}))
