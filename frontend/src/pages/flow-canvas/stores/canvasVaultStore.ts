import { create } from 'zustand'
import { api, uploadFile } from '../../../api/client'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import {
  archiveAssetFromRef,
  fetchLibraryAssets,
  type ArchiveFromRefRequest,
  type LibraryAssetDto,
} from '../../../api/personalization'
import { usePersonalizationStore } from '../../../stores/personalizationStore'
import { isAgentsSpecNode, parseNodeDTO } from '../../workspace/types'
import type {
  SingleNodeRecipeSnapshot,
  WorkspaceNode,
  WorkspaceNodeDTO,
  WorkspaceTake,
} from '../types'
import { useCanvasUiStore } from './canvasUiStore'

interface ProjectMeta {
  id: number
  name: string
  aspectRatio?: string
  showType?: string
}

interface CanvasVaultState {
  projectId: number | null
  projectName: string
  projectMeta: ProjectMeta | null
  loading: boolean
  error: string | null
  /** 项目正式素材树（彻底过滤 AGENTS.md，与画布试错草稿严格隔离） */
  materials: WorkspaceNode[]
  /** 剪辑工程节点（供暗房 TimelineDrawer 使用） */
  editNodes: WorkspaceNode[]
  credits: number | null

  /** 本地灵感图 URL → 已物化的临时 fileRef 缓存（避免重复上传） */
  ephemeralUrlCache: Record<string, { fileRef: string; url: string }>

  loadProjectVault: (projectId: number) => Promise<WorkspaceNode[]>
  renameProject: (name: string) => Promise<void>
  refreshCredits: () => Promise<void>
  uploadToVault: (file: File, parentId?: number | null) => Promise<WorkspaceNode | null>
  /** 画布临时上传（摄像头录制动作视频 / 灵感图首次运行物化 / 本地裁剪），不污染正式素材树 */
  uploadEphemeralBlob: (blob: Blob, filename: string) => Promise<{ fileRef: string; url: string } | null>
  /** 把本地静态灵感图 (/home-showcase/*.jpg) 懒物化为真实后端 fileRef，供生图/生视频节点直接引用 */
  materializeLocalAssetUrl: (localUrl: string) => Promise<{ fileRef: string; url: string } | null>
  createVaultFolder: (title: string, parentId?: number | null) => Promise<WorkspaceNode | null>
  createVaultDoc: (title: string, parentId?: number | null, markdown?: string) => Promise<WorkspaceNode | null>
  duplicateVaultNode: (nodeId: number) => Promise<WorkspaceNode | null>
  importLibraryAssets: (assetIds: number[], parentId?: number | null) => Promise<number>
  createEditNode: (title: string, content?: Record<string, unknown>) => Promise<WorkspaceNode | null>
  updateVaultNode: (
    nodeId: number,
    patch: {
      title?: string
      parentId?: number | null
      clearParent?: boolean
      takes?: WorkspaceTake[]
      favoriteTakeId?: string | null
      content?: Record<string, unknown>
    },
  ) => Promise<WorkspaceNode | null>
  deleteVaultNode: (nodeId: number) => Promise<boolean>
  batchDeleteVaultNodes: (nodeIds: number[]) => Promise<boolean>
  archiveCanvasOutputToVault: (opts: {
    title: string
    kind: 'IMAGE' | 'VIDEO' | 'AUDIO'
    fileRef: string
    url: string
    recipeSnapshot?: SingleNodeRecipeSnapshot | null
    overwriteNodeId?: number | null
    parentId?: number | null
  }) => Promise<WorkspaceNode | null>
  saveVaultNodeToGlobalLibrary: (nodeId: number) => Promise<boolean>
  archiveRefToPersonalLibrary: (payload: ArchiveFromRefRequest) => Promise<LibraryAssetDto | null>
  listPersonalLibraryAssets: () => Promise<LibraryAssetDto[]>
}

export const useCanvasVaultStore = create<CanvasVaultState>((set, get) => ({
  projectId: null,
  projectName: '',
  projectMeta: null,
  loading: false,
  error: null,
  materials: [],
  editNodes: [],
  credits: null,
  ephemeralUrlCache: {},

  loadProjectVault: async (projectId) => {
    set({ projectId, loading: true, error: null })
    try {
      const [proj, rawNodes] = await Promise.all([
        api<ProjectMeta>(`/api/workshop/projects/${projectId}`),
        api<WorkspaceNodeDTO[]>(`/api/workshop/projects/${projectId}/workspace/nodes`),
      ])
      const parsed = (Array.isArray(rawNodes) ? rawNodes : []).map(parseNodeDTO)
      // 严格排除 AGENTS.md，不在 Flow 画布与正式素材抽屉中出现
      const visible = parsed.filter((n) => !isAgentsSpecNode(n))
      const editNodes = visible.filter((n) => n.nodeType === 'EDIT')
      const materials = visible.filter((n) => n.nodeType !== 'EDIT')
      set({
        projectId,
        projectName: proj?.name || '未命名画布',
        projectMeta: proj || null,
        materials,
        editNodes,
        loading: false,
        error: null,
      })
      void get().refreshCredits()
      return visible
    } catch (e: any) {
      const msg = e?.message || '加载画布失败'
      set({ loading: false, error: msg })
      return []
    }
  },

  renameProject: async (name) => {
    const pid = get().projectId
    const clean = name.trim()
    if (!pid || !clean || clean === get().projectName) return
    try {
      await api(`/api/workshop/projects/${pid}`, {
        method: 'PUT',
        body: JSON.stringify({ name: clean }),
      })
      set({ projectName: clean })
      useCanvasUiStore.getState().showToast('画布名称已更新')
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '重命名失败')
    }
  },

  refreshCredits: async () => {
    try {
      const data = await api<{ balance?: number; remaining?: number }>('/api/account/token/overview')
      const bal = typeof data?.balance === 'number' ? data.balance : data?.remaining
      if (typeof bal === 'number') set({ credits: bal })
    } catch {
      // ignore non-fatal credits refresh error
    }
  },

  uploadToVault: async (file, parentId = null) => {
    const pid = get().projectId
    if (!pid) return null
    try {
      const qs = parentId != null ? `?parentId=${parentId}` : ''
      const dto = (await uploadFile(
        `/api/workshop/projects/${pid}/workspace/upload${qs}`,
        file,
      )) as WorkspaceNodeDTO
      const parsed = parseNodeDTO(dto)
      if (!isAgentsSpecNode(parsed)) {
        set((s) => ({
          materials: [parsed, ...s.materials.filter((m) => m.id !== parsed.id)],
        }))
      }
      useCanvasUiStore.getState().showToast(`已入库：${parsed.title}`)
      return parsed
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '上传正式素材失败')
      return null
    }
  },

  uploadEphemeralBlob: async (blob, filename) => {
    const pid = get().projectId
    if (!pid) return null
    try {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' })
      const res = (await uploadFile(
        `/api/workshop/projects/${pid}/workspace/upload-ephemeral`,
        file,
      )) as { fileRef: string; url: string }
      if (!res?.fileRef) return null
      return { fileRef: res.fileRef, url: res.url || `/api/files/${res.fileRef}` }
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '画布临时文件上传失败')
      return null
    }
  },

  materializeLocalAssetUrl: async (localUrl) => {
    if (!localUrl) return null
    const cached = get().ephemeralUrlCache[localUrl]
    if (cached) return cached
    try {
      const resp = await fetch(resolveMediaUrl(localUrl))
      if (!resp.ok) return null
      const blob = await resp.blob()
      const cleanName = localUrl.split('/').pop()?.split('?')[0] || `insp-${Date.now()}.jpg`
      const uploaded = await get().uploadEphemeralBlob(blob, cleanName)
      if (!uploaded) return null
      set((s) => ({
        ephemeralUrlCache: { ...s.ephemeralUrlCache, [localUrl]: uploaded },
      }))
      return uploaded
    } catch {
      return null
    }
  },

  createVaultFolder: async (title, parentId = null) => {
    const pid = get().projectId
    if (!pid || !title.trim()) return null
    try {
      const dto = await api<WorkspaceNodeDTO>(`/api/workshop/projects/${pid}/workspace/nodes`, {
        method: 'POST',
        body: JSON.stringify({
          parentId,
          nodeType: 'GROUP',
          scopeCategory: 'MEDIA',
          mediaKind: 'NONE',
          title: title.trim(),
        }),
      })
      const parsed = parseNodeDTO(dto)
      set((s) => ({ materials: [...s.materials, parsed] }))
      return parsed
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '创建分组失败')
      return null
    }
  },

  createVaultDoc: async (title, parentId = null, markdown = '') => {
    const pid = get().projectId
    if (!pid) return null
    try {
      const dto = await api<WorkspaceNodeDTO>(`/api/workshop/projects/${pid}/workspace/nodes`, {
        method: 'POST',
        body: JSON.stringify({
          parentId,
          nodeType: 'DOCUMENT',
          scopeCategory: 'DOC',
          mediaKind: 'NONE',
          title: title.trim() || '未命名文档',
          contentJson: JSON.stringify({ docKind: 'NOTE', markdown }),
        }),
      })
      const parsed = parseNodeDTO(dto)
      set((s) => ({ materials: [parsed, ...s.materials] }))
      return parsed
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '新建文档失败')
      return null
    }
  },

  duplicateVaultNode: async (nodeId) => {
    const pid = get().projectId
    if (!pid) return null
    try {
      const dto = await api<WorkspaceNodeDTO>(
        `/api/workshop/projects/${pid}/workspace/nodes/${nodeId}/duplicate`,
        { method: 'POST' },
      )
      const parsed = parseNodeDTO(dto)
      set((s) => ({ materials: [parsed, ...s.materials] }))
      useCanvasUiStore.getState().showToast(`已创建副本：${parsed.title}`)
      return parsed
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '创建副本失败')
      return null
    }
  },

  importLibraryAssets: async (assetIds, parentId = null) => {
    const pid = get().projectId
    if (!pid || !assetIds.length) return 0
    try {
      const dtos = await api<WorkspaceNodeDTO[]>(
        `/api/workshop/projects/${pid}/workspace/import-library`,
        {
          method: 'POST',
          body: JSON.stringify({ parentId, assetIds }),
        },
      )
      const added = (Array.isArray(dtos) ? dtos : []).map(parseNodeDTO).filter((n) => !isAgentsSpecNode(n))
      if (added.length) {
        const addedIds = new Set(added.map((a) => a.id))
        set((s) => ({
          materials: [...added, ...s.materials.filter((m) => !addedIds.has(m.id))],
        }))
        useCanvasUiStore.getState().showToast(`已导入 ${added.length} 项素材`)
      }
      return added.length
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '从资产库导入失败')
      return 0
    }
  },

  createEditNode: async (title, content) => {
    const pid = get().projectId
    if (!pid) return null
    try {
      const dto = await api<WorkspaceNodeDTO>(`/api/workshop/projects/${pid}/workspace/nodes`, {
        method: 'POST',
        body: JSON.stringify({
          nodeType: 'EDIT',
          scopeCategory: 'EDIT',
          mediaKind: 'VIDEO',
          title: title.trim() || '主时间线工程',
          contentJson: JSON.stringify(
            content || {
              aspectRatio: '16:9',
              fps: 24,
              tracks: [
                { id: 'track-v1', type: 'VIDEO', name: '主视频轨', muted: false, hidden: false, clips: [] },
                { id: 'track-a1', type: 'AUDIO', name: '配音轨', muted: false, hidden: false, clips: [] },
                { id: 'track-a2', type: 'AUDIO', name: '背景音乐', muted: false, hidden: false, clips: [] },
                { id: 'track-s1', type: 'SUBTITLE', name: '字幕轨', muted: false, hidden: false, clips: [] },
              ],
            },
          ),
        }),
      })
      const parsed = parseNodeDTO(dto)
      set((s) => ({ editNodes: [...s.editNodes, parsed] }))
      return parsed
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '新建时间轴工程失败')
      return null
    }
  },

  updateVaultNode: async (nodeId, patch) => {
    const pid = get().projectId
    if (!pid) return null
    try {
      const body: Record<string, unknown> = {}
      if (patch.title !== undefined) body.title = patch.title
      if (patch.parentId !== undefined) body.parentId = patch.parentId
      if (patch.clearParent !== undefined) body.clearParent = patch.clearParent
      if (patch.favoriteTakeId !== undefined) body.favoriteTakeId = patch.favoriteTakeId
      if (patch.takes !== undefined) body.takesJson = JSON.stringify(patch.takes)
      if (patch.content !== undefined) body.contentJson = JSON.stringify(patch.content)
      const dto = await api<WorkspaceNodeDTO>(`/api/workshop/projects/${pid}/workspace/nodes/${nodeId}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      })
      const parsed = parseNodeDTO(dto)
      set((s) => ({
        materials:
          parsed.nodeType === 'EDIT'
            ? s.materials
            : s.materials.map((m) => (m.id === parsed.id ? parsed : m)),
        editNodes:
          parsed.nodeType === 'EDIT'
            ? s.editNodes.map((e) => (e.id === parsed.id ? parsed : e))
            : s.editNodes,
      }))
      return parsed
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '更新素材失败')
      return null
    }
  },

  deleteVaultNode: async (nodeId) => {
    const pid = get().projectId
    if (!pid) return false
    try {
      await api(`/api/workshop/projects/${pid}/workspace/nodes/${nodeId}`, { method: 'DELETE' })
      set((s) => ({
        materials: s.materials.filter((m) => m.id !== nodeId && m.parentId !== nodeId),
        editNodes: s.editNodes.filter((e) => e.id !== nodeId),
      }))
      useCanvasUiStore.getState().showToast('已移出素材')
      return true
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '移出素材失败')
      return false
    }
  },

  batchDeleteVaultNodes: async (nodeIds) => {
    const pid = get().projectId
    if (!pid || !nodeIds.length) return false
    try {
      for (const id of nodeIds) {
        await api(`/api/workshop/projects/${pid}/workspace/nodes/${id}`, { method: 'DELETE' })
      }
      const rm = new Set(nodeIds)
      set((s) => ({
        materials: s.materials.filter((m) => !rm.has(m.id) && (m.parentId == null || !rm.has(m.parentId))),
        editNodes: s.editNodes.filter((e) => !rm.has(e.id)),
      }))
      useCanvasUiStore.getState().showToast(`已移出 ${nodeIds.length} 项素材`)
      return true
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '批量移出失败')
      return false
    }
  },

  archiveCanvasOutputToVault: async ({
    title,
    kind,
    fileRef,
    url,
    recipeSnapshot,
    overwriteNodeId,
    parentId = null,
  }) => {
    const pid = get().projectId
    if (!pid || !fileRef) return null
    const takeId = `take-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const take: WorkspaceTake = {
      id: takeId,
      kind,
      fileRef,
      url: url || `/api/files/${fileRef}`,
      name: title,
      status: 'READY',
      prompt: recipeSnapshot?.prompt,
      model: recipeSnapshot?.model,
      aspectRatio: recipeSnapshot?.ratio,
      resolution: recipeSnapshot?.resolution,
      durationSec: recipeSnapshot?.durationSec,
      creditsCost: recipeSnapshot?.cost,
      createdAt: new Date().toISOString(),
    }

    if (overwriteNodeId) {
      const existing = get().materials.find((m) => m.id === overwriteNodeId)
      const nextTakes = existing ? [take, ...existing.takes] : [take]
      const nextContent = {
        ...(existing?.content || {}),
        singleAsset: true,
        ...(recipeSnapshot ? { recipeSnapshot } : {}),
      }
      const updated = await get().updateVaultNode(overwriteNodeId, {
        title,
        takes: nextTakes,
        favoriteTakeId: takeId,
        content: nextContent,
      })
      if (updated) useCanvasUiStore.getState().showToast(`已覆盖更新正式素材：${updated.title}`)
      return updated
    }

    try {
      const dto = await api<WorkspaceNodeDTO>(`/api/workshop/projects/${pid}/workspace/nodes`, {
        method: 'POST',
        body: JSON.stringify({
          parentId,
          nodeType: 'ASSET',
          scopeCategory: 'MEDIA',
          mediaKind: kind,
          title,
          favoriteTakeId: takeId,
          takesJson: JSON.stringify([take]),
          contentJson: JSON.stringify({
            singleAsset: true,
            ...(recipeSnapshot ? { recipeSnapshot } : {}),
          }),
        }),
      })
      const parsed = parseNodeDTO(dto)
      set((s) => ({ materials: [parsed, ...s.materials] }))
      useCanvasUiStore.getState().showToast(`已存入项目正式素材：${parsed.title}`)
      return parsed
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '存入正式素材库失败')
      return null
    }
  },

  saveVaultNodeToGlobalLibrary: async (nodeId) => {
    const pid = get().projectId
    if (!pid) return false
    try {
      await api(`/api/workshop/projects/${pid}/workspace/nodes/${nodeId}/save-to-library`, {
        method: 'POST',
      })
      void usePersonalizationStore.getState().refreshAssets()
      useCanvasUiStore.getState().showToast('已收入常驻资产')
      return true
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '收入常驻资产失败')
      return false
    }
  },

  archiveRefToPersonalLibrary: async (payload) => {
    if (!payload?.fileRef) return null
    try {
      const saved = await archiveAssetFromRef(payload)
      void usePersonalizationStore.getState().refreshAssets()
      useCanvasUiStore.getState().showToast('已收入常驻资产')
      return saved
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '收入常驻资产失败')
      return null
    }
  },

  listPersonalLibraryAssets: async () => {
    try {
      const list = await fetchLibraryAssets()
      return Array.isArray(list) ? list : []
    } catch {
      return []
    }
  },
}))
