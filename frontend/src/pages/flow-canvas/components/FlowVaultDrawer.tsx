import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { AnimatePresence, motion } from 'motion/react'
import { fetchLibraryAssets, type LibraryAssetDto } from '../../../api/personalization'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { usePersonalizationStore } from '../../../stores/personalizationStore'
import { ModelBrandIcon, findModelCatalogItem } from '../../workspace/modelCatalog'
import {
  getNodeModality,
  getPrimaryTake,
  getSingleRecipeSnapshot,
  isContainerType,
  type WorkspaceNode,
} from '../../workspace/types'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import { getVaultPointerId } from '../utils/nodeDerivation'
import {
  SculptArchiveIcon,
  SculptAudioIcon,
  SculptCameraIcon,
  SculptCheckIcon,
  SculptChevronIcon,
  SculptCloseIcon,
  SculptCopyIcon,
  SculptDownloadIcon,
  SculptExpandIcon,
  SculptFolderIcon,
  SculptGridIcon,
  SculptHeartIcon,
  SculptImageIcon,
  SculptLibraryIcon,
  SculptListIcon,
  SculptPlusIcon,
  SculptSearchIcon,
  SculptTextIcon,
  SculptTimelineIcon,
  SculptTrashIcon,
  SculptUndoIcon,
  SculptUploadIcon,
  SculptVideoIcon,
} from './FlowSculptIcons'

interface VaultCtxState {
  kind: 'blank' | 'container' | 'item'
  nodeId?: number
  x: number
  y: number
  flyout?: 'new' | 'move' | null
}

const IP_KIND_LABEL: Record<string, string> = {
  CHARACTER: '角色',
  STYLE: '风格',
  SCENE: '场景',
  PROP: '道具',
  VOICE: '声音',
}

function resolvePersonalAssetModality(asset: LibraryAssetDto): 'IMAGE' | 'VIDEO' | 'AUDIO' {
  const ipk = String(asset.ipKind || '').toUpperCase()
  const cat = String(asset.category || '').toUpperCase()
  const ct = String(asset.contentType || '').toLowerCase()
  const ref = String(asset.fileRef || '')
  if (ipk === 'VOICE' || cat === 'AUDIO' || ct.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(ref)) {
    return 'AUDIO'
  }
  if (ct.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(ref)) {
    return 'VIDEO'
  }
  return 'IMAGE'
}

function personalAssetMediaUrl(asset: LibraryAssetDto): string {
  const ref = (asset.fileRef || '').trim()
  if (!ref) return ''
  if (ref.startsWith('http://') || ref.startsWith('https://') || ref.startsWith('/')) {
    return resolveMediaUrl(ref)
  }
  return resolveMediaUrl(`/api/files/${ref}`)
}

function docExcerpt(node: WorkspaceNode): string {
  const raw = typeof node.content?.markdown === 'string' ? node.content.markdown : node.description || ''
  return (
    raw
      .replace(/^#+\s*/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\s*\n+\s*/g, ' ')
      .trim() || '空文档'
  )
}

/**
 * 暗房雕塑级素材抽屉（完整继承旧版画布 MaterialPanel 核心前端逻辑）：
 * - 自由嵌套文件夹容器（树状折叠 + 拖拽移入 + 全部展开/收起 + 最近查看快跳）
 * - 宫格视觉瀑布流 ↔ 列表分类双视图 + 左下角隐形悬停缩放条（75%–150%）
 * - 右键并排二级浮层（新建子分组/文档 · 移动到容器 · 喜欢 · 副本 · 资产库双向同步 · 规格气泡）
 * - 单击即暗房预览 / 文档就地编辑，双击即投放画布，Ctrl/Cmd 多选批量操作，支持桌面拖入上传
 */
const EMPTY_CANVAS_NODES: ReturnType<typeof useCanvasGraphStore.getState>['nodes'] = []

export default function FlowVaultDrawer() {
  const {
    vaultDrawerOpen,
    setVaultDrawerOpen,
    vaultLayout,
    setVaultLayout,
    vaultSearch,
    setVaultSearch,
    vaultHighlightId,
    openWebcamCapture,
    openConfirm,
    sendNodesToTimeline,
    showToast,
  } = useCanvasUiStore(
    useShallow((s) => ({
      vaultDrawerOpen: s.vaultDrawerOpen,
      setVaultDrawerOpen: s.setVaultDrawerOpen,
      vaultLayout: s.vaultLayout,
      setVaultLayout: s.setVaultLayout,
      vaultSearch: s.vaultSearch,
      setVaultSearch: s.setVaultSearch,
      vaultHighlightId: s.vaultHighlightId,
      openWebcamCapture: s.openWebcamCapture,
      openConfirm: s.openConfirm,
      sendNodesToTimeline: s.sendNodesToTimeline,
      showToast: s.showToast,
    })),
  )
  const {
    projectId,
    folderId,
    materials,
    refreshVaultMaterialsSilent,
    uploadToVault,
    createVaultFolder,
    createVaultDoc,
    updateVaultNode,
    duplicateVaultNode,
    deleteVaultNode,
    batchDeleteVaultNodes,
    importLibraryAssets,
    saveVaultNodeToGlobalLibrary,
  } = useCanvasVaultStore(
    useShallow((s) => ({
      projectId: s.projectId,
      folderId: s.folderId,
      materials: s.materials,
      refreshVaultMaterialsSilent: s.refreshVaultMaterialsSilent,
      uploadToVault: s.uploadToVault,
      createVaultFolder: s.createVaultFolder,
      createVaultDoc: s.createVaultDoc,
      updateVaultNode: s.updateVaultNode,
      duplicateVaultNode: s.duplicateVaultNode,
      deleteVaultNode: s.deleteVaultNode,
      batchDeleteVaultNodes: s.batchDeleteVaultNodes,
      importLibraryAssets: s.importLibraryAssets,
      saveVaultNodeToGlobalLibrary: s.saveVaultNodeToGlobalLibrary,
    })),
  )
  const { addSourceFromMaterial, addSourceFromLibraryAsset, rebuildRecipeOnCanvas, nodes, requestCamera } =
    useCanvasGraphStore(
      useShallow((s) => ({
        addSourceFromMaterial: s.addSourceFromMaterial,
        addSourceFromLibraryAsset: s.addSourceFromLibraryAsset,
        rebuildRecipeOnCanvas: s.rebuildRecipeOnCanvas,
        nodes: vaultDrawerOpen ? s.nodes : EMPTY_CANVAS_NODES,
        requestCamera: s.requestCamera,
      })),
    )
  const personalAssets = usePersonalizationStore((s) => s.personalAssets)
  const personalLoaded = usePersonalizationStore((s) => s.loaded)
  const ensurePersonalLoaded = usePersonalizationStore((s) => s.ensureLoaded)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploadParentRef = useRef<number | null>(null)
  const addMenuWrapRef = useRef<HTMLDivElement>(null)
  const clickTimerRef = useRef<number | null>(null)

  const [vaultScope, setVaultScope] = useState<'project' | 'personal'>('project')
  const [previewPersonalAsset, setPreviewPersonalAsset] = useState<LibraryAssetDto | null>(null)
  const [collapsedIds, setCollapsedIds] = useState<Record<number, boolean>>({})
  const [recentFolderIds, setRecentFolderIds] = useState<number[]>([])
  const [recentOpen, setRecentOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [mediaScale, setMediaScale] = useState(1)
  const [showZoom, setShowZoom] = useState(false)
  const [dragOverFile, setDragOverFile] = useState(false)
  const [dragTargetFolderId, setDragTargetFolderId] = useState<number | null>(null)
  const [addMenuOpen, setAddMenuOpen] = useState(false)

  // 右键主/副并排浮层 + 信息气泡 + 内联重命名/建组模态 + 资产库导入模态 + 单项预览/文档编辑
  const [ctxMenu, setCtxMenu] = useState<VaultCtxState | null>(null)
  const [infoPop, setInfoPop] = useState<{ nodeId: number; x: number; y: number } | null>(null)
  const [nameModal, setNameModal] = useState<
    | { kind: 'new-folder'; parentId: number | null; value: string }
    | { kind: 'rename'; nodeId: number; value: string }
    | null
  >(null)
  const [libModal, setLibModal] = useState<{
    parentId: number | null
    items: LibraryAssetDto[]
    loading: boolean
    picked: number[]
  } | null>(null)
  const [previewNodeId, setPreviewNodeId] = useState<number | null>(null)
  const [docDraft, setDocDraft] = useState('')
  const [savingDoc, setSavingDoc] = useState(false)

  const previewNode = useMemo(
    () => (previewNodeId != null ? materials.find((m) => m.id === previewNodeId) ?? null : null),
    [materials, previewNodeId],
  )

  useEffect(() => {
    if (!previewNode || previewNode.nodeType !== 'DOCUMENT') return
    setDocDraft(typeof previewNode.content?.markdown === 'string' ? previewNode.content.markdown : previewNode.description || '')
  }, [previewNode?.id])

  useEffect(() => {
    if (vaultDrawerOpen && vaultScope === 'personal') {
      void ensurePersonalLoaded()
    } else if (vaultDrawerOpen && vaultScope === 'project' && folderId != null) {
      void refreshVaultMaterialsSilent()
    }
  }, [vaultDrawerOpen, vaultScope, folderId, ensurePersonalLoaded, refreshVaultMaterialsSilent])

  // 高亮定位素材：自动展开所有祖先分组并滚动居中
  useEffect(() => {
    if (!vaultDrawerOpen || vaultHighlightId == null) return
    const target = materials.find((m) => m.id === vaultHighlightId)
    if (target?.parentId != null) {
      setCollapsedIds((prev) => {
        const next = { ...prev }
        let cur: number | null = target.parentId
        while (cur != null) {
          next[cur] = false
          cur = materials.find((x) => x.id === cur)?.parentId ?? null
        }
        return next
      })
    }
    const timer = window.requestAnimationFrame(() => {
      document.getElementById(`fc_vault_${vaultHighlightId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
    })
    return () => window.cancelAnimationFrame(timer)
  }, [vaultDrawerOpen, vaultHighlightId, materials])

  // 点击外部或 Esc 收起浮层
  useEffect(() => {
    const close = () => {
      setCtxMenu(null)
      setInfoPop(null)
    }
    const onDown = (e: MouseEvent) => {
      if (addMenuOpen && addMenuWrapRef.current && !addMenuWrapRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const consumed = Boolean(
          ctxMenu || infoPop || addMenuOpen || nameModal || previewPersonalAsset || previewNodeId != null || libModal,
        )
        setCtxMenu(null)
        setInfoPop(null)
        setAddMenuOpen(false)
        setNameModal(null)
        if (previewPersonalAsset) setPreviewPersonalAsset(null)
        else if (previewNodeId != null) setPreviewNodeId(null)
        else if (libModal) setLibModal(null)
        if (consumed) {
          e.preventDefault()
          e.stopPropagation()
        }
      }
    }
    window.addEventListener('click', close)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [addMenuOpen, previewNodeId, previewPersonalAsset, libModal])

  // 树形映射
  const childrenMap = useMemo(() => {
    const map = new Map<number | null, WorkspaceNode[]>()
    for (const m of materials) {
      const key = m.parentId ?? null
      const arr = map.get(key) || []
      arr.push(m)
      map.set(key, arr)
    }
    map.forEach((arr) => arr.sort((a, b) => a.sortOrder - b.sortOrder || b.id - a.id))
    return map
  }, [materials])

  const allContainers = useMemo(() => {
    const out: Array<{ node: WorkspaceNode; path: string[]; depth: number }> = []
    const walk = (pid: number | null, path: string[], depth: number) => {
      for (const n of childrenMap.get(pid) || []) {
        if (isContainerType(n.nodeType)) {
          const nextPath = [...path, n.title]
          out.push({ node: n, path: nextPath, depth })
          walk(n.id, nextPath, depth + 1)
        }
      }
    }
    walk(null, [], 0)
    return out
  }, [childrenMap])

  const onCanvasMatIds = useMemo(
    () => new Set(nodes.map((n) => getVaultPointerId(n)).filter((id): id is number => id != null)),
    [nodes],
  )

  const leafCount = useMemo(() => materials.filter((m) => !isContainerType(m.nodeType)).length, [materials])
  const anyContainerOpen = allContainers.some((c) => !collapsedIds[c.node.id])

  const qLower = vaultSearch.trim().toLowerCase()
  const matchesQuery = (node: WorkspaceNode): boolean => {
    if (!qLower) return true
    if (node.title.toLowerCase().includes(qLower)) return true
    if (node.nodeType === 'DOCUMENT' && typeof node.content?.markdown === 'string') {
      return node.content.markdown.toLowerCase().includes(qLower)
    }
    return false
  }

  const filteredPersonalAssets = useMemo(() => {
    if (!qLower) return personalAssets
    return personalAssets.filter((a) => {
      if ((a.name || '').toLowerCase().includes(qLower)) return true
      if ((a.description || '').toLowerCase().includes(qLower)) return true
      const roleLbl = a.ipKind ? IP_KIND_LABEL[String(a.ipKind).toUpperCase()] || '' : ''
      if (roleLbl && roleLbl.includes(qLower)) return true
      if (Array.isArray(a.tags) && a.tags.some((t) => String(t).toLowerCase().includes(qLower))) return true
      if (typeof a.tags === 'string' && a.tags.toLowerCase().includes(qLower)) return true
      return false
    })
  }, [personalAssets, qLower])

  const allMatchingLeaves = useMemo(() => {
    const out: WorkspaceNode[] = []
    const walk = (pid: number | null) => {
      const kids = childrenMap.get(pid) || []
      for (const k of kids) {
        if (!isContainerType(k.nodeType) && matchesQuery(k)) out.push(k)
      }
      for (const k of kids) {
        if (isContainerType(k.nodeType)) walk(k.id)
      }
    }
    walk(null)
    return out
  }, [childrenMap, qLower])

  const markFolderRecent = (folderId: number) => {
    setRecentFolderIds((prev) => [folderId, ...prev.filter((id) => id !== folderId)].slice(0, 6))
  }

  const toggleCollapseFolder = (id: number) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const collapseAllFolders = (fold: boolean) => {
    const next: Record<number, boolean> = {}
    for (const c of allContainers) next[c.node.id] = fold
    setCollapsedIds(next)
  }

  const triggerUpload = (parentId: number | null) => {
    uploadParentRef.current = parentId
    fileInputRef.current?.click()
  }

  const handleUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    const pid = uploadParentRef.current
    for (const f of files) {
      await uploadToVault(f, pid)
    }
    if (pid != null) setCollapsedIds((prev) => ({ ...prev, [pid]: false }))
  }

  const openLibraryPicker = async (parentId: number | null) => {
    setLibModal({ parentId, items: [], loading: true, picked: [] })
    try {
      const assets = await fetchLibraryAssets()
      setLibModal({ parentId, items: Array.isArray(assets) ? assets : [], loading: false, picked: [] })
    } catch {
      setLibModal({ parentId, items: [], loading: false, picked: [] })
      showToast('加载个人资产库失败')
    }
  }

  const handleExportZip = () => {
    if (!projectId) return
    const token = localStorage.getItem('token') || ''
    const url = `/api/workshop/projects/${projectId}/workspace/export-project${
      token ? `?token=${encodeURIComponent(token)}` : ''
    }`
    window.open(url, '_blank')
  }

  const handleDownloadNode = (mat: WorkspaceNode) => {
    if (mat.nodeType === 'DOCUMENT') {
      const blob = new Blob([String(mat.content?.markdown || '')], { type: 'text/markdown;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = mat.title.endsWith('.md') ? mat.title : `${mat.title}.md`
      a.click()
      URL.revokeObjectURL(url)
      return
    }
    const take = getPrimaryTake(mat)
    if (take?.url) {
      const a = document.createElement('a')
      a.href = resolveMediaUrl(take.url)
      a.download = mat.title
      a.target = '_blank'
      a.click()
    }
  }

  const handleToggleLike = async (mat: WorkspaceNode) => {
    const liked = !mat.content?.liked
    await updateVaultNode(mat.id, { content: { ...(mat.content || {}), liked } })
  }

  const openCtx = (e: React.MouseEvent, kind: VaultCtxState['kind'], nodeId?: number) => {
    e.preventDefault()
    e.stopPropagation()
    setInfoPop(null)
    const vw = window.innerWidth
    const vh = window.innerHeight
    setCtxMenu({
      kind,
      nodeId,
      x: Math.min(e.clientX + 4, vw - 220),
      y: Math.max(10, Math.min(e.clientY + 4, vh - 360)),
      flyout: null,
    })
  }

  const handleItemClick = (e: React.MouseEvent, mat: WorkspaceNode) => {
    e.stopPropagation()
    if (e.ctrlKey || e.metaKey) {
      setSelectedIds((prev) => (prev.includes(mat.id) ? prev.filter((x) => x !== mat.id) : [...prev, mat.id]))
      return
    }
    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current)
    clickTimerRef.current = window.setTimeout(() => {
      if (mat.parentId != null) markFolderRecent(mat.parentId)
      setPreviewNodeId(mat.id)
    }, 170)
  }

  const handleItemDoubleClick = (e: React.MouseEvent, mat: WorkspaceNode) => {
    e.stopPropagation()
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
    }
    const id = addSourceFromMaterial(mat)
    requestCamera({ kind: 'focus', nodeIds: [id], restrained: true })
    showToast(`已放到画布：${mat.title}`)
  }

  const renderModalityGlyph = (kind: ReturnType<typeof getNodeModality>, size = 18) => {
    if (kind === 'VIDEO') return <SculptVideoIcon size={size} />
    if (kind === 'AUDIO') return <SculptAudioIcon size={size} />
    if (kind === 'DOCUMENT') return <SculptTextIcon size={size} />
    return <SculptImageIcon size={size} />
  }

  const summonPersonalAsset = (asset: LibraryAssetDto) => {
    const id = addSourceFromLibraryAsset(asset)
    requestCamera({ kind: 'focus', nodeIds: [id], restrained: true })
    showToast(`已放到画布：${asset.name}`)
  }

  const renderPersonalAssetCard = (asset: LibraryAssetDto) => {
    const kind = resolvePersonalAssetModality(asset)
    const url = personalAssetMediaUrl(asset)
    const roleLabel = asset.ipKind ? IP_KIND_LABEL[String(asset.ipKind).toUpperCase()] || '' : ''
    return (
      <div
        key={asset.id}
        className="fc-vault-card"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-flow-library-asset', String(asset.id))
          e.dataTransfer.effectAllowed = 'copy'
        }}
        onClick={(e) => {
          e.stopPropagation()
          if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current)
          clickTimerRef.current = window.setTimeout(() => {
            setPreviewPersonalAsset(asset)
          }, 170)
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          if (clickTimerRef.current) {
            window.clearTimeout(clickTimerRef.current)
            clickTimerRef.current = null
          }
          summonPersonalAsset(asset)
        }}
      >
        <div className="fc-vault-thumb">
          {url && kind === 'VIDEO' ? (
            <video src={url} muted playsInline preload="metadata" />
          ) : url && kind === 'IMAGE' ? (
            <img src={resolveMediaUrl(url, { w: 320, kind: 'image' })} alt={asset.name} loading="lazy" decoding="async" />
          ) : (
            <span className="fc-vault-thumb-empty">{renderModalityGlyph(kind, 22)}</span>
          )}

          {Boolean(asset.pinned) && <span className="fc-v-corner-dot" title="已置顶" />}

          <div className="fc-vault-hover-acts">
            <button
              type="button"
              className="fc-vault-act-btn is-solid"
              title="放入画布"
              aria-label="放入画布"
              onClick={(e) => {
                e.stopPropagation()
                summonPersonalAsset(asset)
              }}
            >
              <SculptPlusIcon size={12} />
            </button>
          </div>
        </div>

        <div className="fc-vpersonal-foot">
          <div className="fc-vault-cap" title={asset.name}>
            {asset.name}
          </div>
          {roleLabel && <span className="fc-vpersonal-role">{roleLabel}</span>}
        </div>
      </div>
    )
  }

  const renderLeafCard = (mat: WorkspaceNode, compactList = false) => {
    const take = getPrimaryTake(mat)
    const kind = getNodeModality(mat)
    const inCanvas = onCanvasMatIds.has(mat.id)
    const liked = Boolean(mat.content?.liked)
    const isSel = selectedIds.includes(mat.id)

    if (compactList && kind === 'DOCUMENT') {
      return (
        <div
          key={mat.id}
          id={`fc_vault_${mat.id}`}
          className={`fc-vdoc-row ${isSel ? 'is-selected' : ''} ${vaultHighlightId === mat.id ? 'is-located' : ''}`}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('application/x-flow-material', String(mat.id))
            e.dataTransfer.effectAllowed = 'copyMove'
          }}
          onClick={(e) => handleItemClick(e, mat)}
          onDoubleClick={(e) => handleItemDoubleClick(e, mat)}
          onContextMenu={(e) => openCtx(e, 'item', mat.id)}
        >
          <SculptTextIcon size={15} className="fc-vdoc-ico" />
          <div className="fc-vdoc-copy">
            <div className="fc-vdoc-title">{mat.title}</div>
            <div className="fc-vdoc-excerpt">{docExcerpt(mat)}</div>
          </div>
          {inCanvas && <span className="fc-v-dot" title="已在画布" />}
        </div>
      )
    }

    return (
      <div
        key={mat.id}
        id={`fc_vault_${mat.id}`}
        className={`fc-vault-card ${isSel ? 'is-selected' : ''} ${vaultHighlightId === mat.id ? 'is-located' : ''}`}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-flow-material', String(mat.id))
          e.dataTransfer.effectAllowed = 'copyMove'
        }}
        onClick={(e) => handleItemClick(e, mat)}
        onDoubleClick={(e) => handleItemDoubleClick(e, mat)}
        onContextMenu={(e) => openCtx(e, 'item', mat.id)}
      >
        <div className="fc-vault-thumb">
          {take?.url && kind === 'VIDEO' ? (
            <video src={resolveMediaUrl(take.url)} muted playsInline preload="metadata" />
          ) : take?.url && kind === 'IMAGE' ? (
            <img src={resolveMediaUrl(take.url, { w: 320, kind: 'image' })} alt={mat.title} loading="lazy" decoding="async" />
          ) : (
            <span className="fc-vault-thumb-empty">{renderModalityGlyph(kind, 22)}</span>
          )}

          {/* 极简状态光点（替代文字徽章） */}
          {inCanvas && <span className="fc-v-corner-dot" title="已在画布" />}
          {liked && (
            <span className="fc-v-like-dot" aria-hidden="true">
              <SculptHeartIcon size={10} active />
            </span>
          )}

          {/* 悬停浮层快键（极简纯图标） */}
          <div className="fc-vault-hover-acts">
            <button
              type="button"
              className="fc-vault-act-btn is-solid"
              title="放入画布"
              aria-label="放入画布"
              onClick={(e) => {
                e.stopPropagation()
                const id = addSourceFromMaterial(mat)
                requestCamera({ kind: 'focus', nodeIds: [id], restrained: true })
                showToast(`已放到画布：${mat.title}`)
              }}
            >
              <SculptPlusIcon size={12} />
            </button>
            <button
              type="button"
              className={`fc-vault-act-btn ${liked ? 'is-on' : ''}`}
              title={liked ? '取消喜欢' : '喜欢'}
              aria-label="喜欢"
              onClick={(e) => {
                e.stopPropagation()
                void handleToggleLike(mat)
              }}
            >
              <SculptHeartIcon size={11} active={liked} />
            </button>
          </div>
        </div>

        <div className="fc-vault-cap" title={mat.title}>
          {mat.title}
        </div>
      </div>
    )
  }

  const renderFolderSection = (container: WorkspaceNode): React.ReactNode => {
    const kids = childrenMap.get(container.id) || []
    const subFolders = kids.filter((k) => isContainerType(k.nodeType))
    const leaves = kids.filter((k) => !isContainerType(k.nodeType) && matchesQuery(k))
    const renderedSubs = subFolders.map(renderFolderSection).filter(Boolean)
    if (qLower && !leaves.length && !renderedSubs.length && !container.title.toLowerCase().includes(qLower)) {
      return null
    }
    const folded = !qLower && Boolean(collapsedIds[container.id])
    const isDropTarget = dragTargetFolderId === container.id

    return (
      <div
        key={container.id}
        id={`fc_vault_sec_${container.id}`}
        className={`fc-vfolder ${isDropTarget ? 'is-drop-target' : ''}`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('application/x-flow-material')) {
            e.preventDefault()
            e.stopPropagation()
            setDragTargetFolderId(container.id)
          }
        }}
        onDragLeave={() => {
          if (dragTargetFolderId === container.id) setDragTargetFolderId(null)
        }}
        onDrop={(e) => {
          const rawId = e.dataTransfer.getData('application/x-flow-material')
          if (!rawId) return
          e.preventDefault()
          e.stopPropagation()
          setDragTargetFolderId(null)
          const itemId = Number(rawId)
          if (itemId && itemId !== container.id) {
            void updateVaultNode(itemId, { parentId: container.id })
            setCollapsedIds((prev) => ({ ...prev, [container.id]: false }))
          }
        }}
      >
        <button
          type="button"
          className="fc-vfolder-head"
          onClick={() => {
            toggleCollapseFolder(container.id)
            markFolderRecent(container.id)
          }}
          onContextMenu={(e) => openCtx(e, 'container', container.id)}
        >
          <SculptChevronIcon size={11} dir={folded ? 'right' : 'down'} className="fc-vfolder-chev" />
          <SculptFolderIcon size={14} open={!folded} />
          <span className="fc-vfolder-title">{container.title}</span>
          <span className="fc-vfolder-cnt tabular">{leaves.length}</span>
        </button>

        {!folded && (
          <div className="fc-vfolder-body">
            {renderedSubs}
            {leaves.length > 0 && (
              <div
                className="fc-vault-grid"
                style={{ ['--fc-vcol-min' as string]: `${Math.round(132 * mediaScale)}px` }}
              >
                {leaves.map((m) => renderLeafCard(m, true))}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  const rootKids = childrenMap.get(null) || []
  const rootLeaves = rootKids.filter((k) => !isContainerType(k.nodeType) && matchesQuery(k))
  const rootFolders = rootKids.filter((k) => isContainerType(k.nodeType))
  const ctxTarget = ctxMenu?.nodeId ? materials.find((m) => m.id === ctxMenu.nodeId) : undefined
  const infoTarget = infoPop ? materials.find((m) => m.id === infoPop.nodeId) : undefined
  const recentFolders = recentFolderIds
    .map((id) => allContainers.find((c) => c.node.id === id))
    .filter((x): x is { node: WorkspaceNode; path: string[]; depth: number } => Boolean(x))

  const submitNameModal = async () => {
    if (!nameModal) return
    const val = nameModal.value.trim()
    const snap = nameModal
    setNameModal(null)
    if (!val) return
    if (snap.kind === 'new-folder') {
      const created = await createVaultFolder(val, snap.parentId)
      if (created && snap.parentId != null) {
        setCollapsedIds((prev) => ({ ...prev, [snap.parentId!]: false }))
      }
    } else {
      await updateVaultNode(snap.nodeId, { title: val })
    }
  }

  return (
    <>
      <AnimatePresence>
        {vaultDrawerOpen && (
          <motion.aside
            key="fc-vault-drawer"
            className={`fc-side-drawer ${dragOverFile ? 'is-dragover' : ''}`}
            aria-label="素材"
            initial={{ opacity: 0, x: 24, scale: 0.985 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 20, scale: 0.985 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.78 }}
            onDragOver={(e) => {
              if (vaultScope === 'project' && e.dataTransfer?.types?.includes('Files')) {
                e.preventDefault()
                setDragOverFile(true)
              }
            }}
            onDragLeave={() => setDragOverFile(false)}
            onDrop={async (e) => {
              if (vaultScope !== 'project' || !e.dataTransfer?.files?.length) return
              e.preventDefault()
              setDragOverFile(false)
              for (const f of Array.from(e.dataTransfer.files)) {
                await uploadToVault(f, null)
              }
            }}
          >
            {/* 极简顶栏：本项目 | 常驻资产 2 段切换 + 数字 | 视图与添加菜单 + 关闭 */}
            <div className="fc-drawer-head">
              <div className="fc-drawer-head-left">
                <div className="fc-vault-scope-seg" role="tablist" aria-label="素材范围">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={vaultScope === 'project'}
                    className={`fc-vault-scope-btn ${vaultScope === 'project' ? 'is-active' : ''}`}
                    onClick={() => setVaultScope('project')}
                  >
                    本项目
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={vaultScope === 'personal'}
                    className={`fc-vault-scope-btn ${vaultScope === 'personal' ? 'is-active' : ''}`}
                    onClick={() => {
                      setVaultScope('personal')
                      setSelectedIds([])
                      setRecentOpen(false)
                      setDragOverFile(false)
                    }}
                  >
                    常驻资产
                  </button>
                </div>
                <span className="fc-drawer-cnt tabular">
                  {vaultScope === 'project' ? leafCount : filteredPersonalAssets.length}
                </span>
              </div>

              <div className="fc-drawer-head-right">
                {vaultScope === 'project' && (
                  <>
                    {/* 列表 ↔ 宫格 滑动开关 */}
                    <div className="fc-seg-icon" role="tablist" aria-label="视图切换">
                      <motion.span
                        className="fc-seg-icon-thumb"
                        aria-hidden="true"
                        initial={false}
                        animate={{ x: vaultLayout === 'list' ? 0 : 28 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      />
                      <button
                        type="button"
                        role="tab"
                        aria-selected={vaultLayout === 'list'}
                        title="分组列表"
                        onClick={() => setVaultLayout('list')}
                      >
                        <SculptListIcon size={13} active={vaultLayout === 'list'} />
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={vaultLayout === 'grid'}
                        title="视觉宫格"
                        onClick={() => setVaultLayout('grid')}
                      >
                        <SculptGridIcon size={13} active={vaultLayout === 'grid'} />
                      </button>
                    </div>

                    {/* 收敛式 + 操作二级浮层 */}
                    <div ref={addMenuWrapRef} className="fc-vault-add-wrap">
                      <button
                        type="button"
                        className={`fc-drawer-icon-btn is-accent ${addMenuOpen ? 'is-open' : ''}`}
                        title="添加或导入"
                        aria-label="添加或导入"
                        aria-expanded={addMenuOpen}
                        onClick={() => setAddMenuOpen((v) => !v)}
                      >
                        <SculptPlusIcon size={14} />
                      </button>

                      <AnimatePresence>
                        {addMenuOpen && (
                          <motion.div
                            className="fc-vault-add-menu"
                            role="menu"
                            initial={{ opacity: 0, y: -6, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.96 }}
                            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              className="fc-ctx-item"
                              onClick={() => {
                                setAddMenuOpen(false)
                                triggerUpload(null)
                              }}
                            >
                              <span className="fc-ctx-left"><SculptUploadIcon size={14} /><span>上传本地</span></span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="fc-ctx-item"
                              onClick={() => {
                                setAddMenuOpen(false)
                                openWebcamCapture(null, 'vault')
                              }}
                            >
                              <span className="fc-ctx-left"><SculptCameraIcon size={14} /><span>录制视频</span></span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="fc-ctx-item"
                              onClick={() => {
                                setAddMenuOpen(false)
                                void openLibraryPicker(null)
                              }}
                            >
                              <span className="fc-ctx-left"><SculptLibraryIcon size={14} /><span>导入到本项目</span></span>
                            </button>
                            <div className="fc-ctx-sep" />
                            <button
                              type="button"
                              role="menuitem"
                              className="fc-ctx-item"
                              onClick={() => {
                                setAddMenuOpen(false)
                                setNameModal({ kind: 'new-folder', parentId: null, value: '' })
                              }}
                            >
                              <span className="fc-ctx-left"><SculptFolderIcon size={14} /><span>新建分组</span></span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="fc-ctx-item"
                              onClick={async () => {
                                setAddMenuOpen(false)
                                const created = await createVaultDoc('未命名文档', null, '')
                                if (created) setPreviewNodeId(created.id)
                              }}
                            >
                              <span className="fc-ctx-left"><SculptTextIcon size={14} /><span>新建文档</span></span>
                            </button>
                            <div className="fc-ctx-sep" />
                            <button
                              type="button"
                              role="menuitem"
                              className="fc-ctx-item"
                              onClick={() => {
                                setAddMenuOpen(false)
                                handleExportZip()
                              }}
                            >
                              <span className="fc-ctx-left"><SculptDownloadIcon size={14} /><span>导出打包 ZIP</span></span>
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  className="fc-drawer-icon-btn"
                  aria-label="关闭素材"
                  onClick={() => setVaultDrawerOpen(false)}
                >
                  <SculptCloseIcon size={13} />
                </button>
              </div>
            </div>

            {/* 极简搜索胶囊 + 最近查看分组浮层 + 展开/收起全部分组 */}
            <div className="fc-drawer-toolbar">
              <div className="fc-vsearch-wrap">
                <SculptSearchIcon size={13} className="fc-vsearch-ico" />
                <input
                  className="fc-drawer-search"
                  placeholder="搜索…"
                  value={vaultSearch}
                  onFocus={() => {
                    if (vaultScope === 'project' && !vaultSearch.trim() && recentFolders.length > 0) {
                      setRecentOpen(true)
                    }
                  }}
                  onBlur={() => window.setTimeout(() => setRecentOpen(false), 160)}
                  onChange={(e) => {
                    setVaultSearch(e.target.value)
                    setRecentOpen(false)
                  }}
                />
                {vaultSearch && (
                  <button
                    type="button"
                    className="fc-vsearch-clear"
                    aria-label="清除搜索"
                    onClick={() => setVaultSearch('')}
                  >
                    <SculptCloseIcon size={10} />
                  </button>
                )}

                <AnimatePresence>
                  {vaultScope === 'project' && recentOpen && !vaultSearch.trim() && recentFolders.length > 0 && (
                    <motion.div
                      className="fc-vrecent-pop"
                      initial={{ opacity: 0, y: -4, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.14 }}
                    >
                      {recentFolders.map((entry) => (
                        <button
                          key={entry.node.id}
                          type="button"
                          className="fc-ctx-item"
                          onMouseDown={(e) => {
                            e.preventDefault()
                            setRecentOpen(false)
                            setVaultLayout('list')
                            setCollapsedIds((prev) => ({ ...prev, [entry.node.id]: false }))
                            window.requestAnimationFrame(() => {
                              document
                                .getElementById(`fc_vault_sec_${entry.node.id}`)
                                ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                            })
                          }}
                        >
                          <span className="fc-ctx-left">
                            <SculptFolderIcon size={13} />
                            <span>{entry.path.join(' / ')}</span>
                          </span>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {vaultScope === 'project' && vaultLayout === 'list' && allContainers.length > 0 && (
                <button
                  type="button"
                  className="fc-drawer-icon-btn"
                  title={anyContainerOpen ? '收起全部分组' : '展开全部分组'}
                  onClick={() => collapseAllFolders(anyContainerOpen)}
                >
                  <SculptChevronIcon size={12} dir={anyContainerOpen ? 'up' : 'down'} />
                </button>
              )}

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,video/*,audio/*"
                style={{ display: 'none' }}
                onChange={handleUploadChange}
              />
            </div>

            {/* 多选批量操作条 */}
            <AnimatePresence>
              {vaultScope === 'project' && selectedIds.length > 1 && (
                <motion.div
                  className="fc-vbulk-bar"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.16 }}
                >
                  <span className="tabular">{selectedIds.length} 项</span>
                  <div className="fc-vbulk-acts">
                    <button
                      type="button"
                      className="fc-vbulk-btn is-solid"
                      onClick={() => {
                        const targets = materials.filter((m) => selectedIds.includes(m.id) && !isContainerType(m.nodeType))
                        const createdIds = targets.map((m) => addSourceFromMaterial(m))
                        if (createdIds.length) requestCamera({ kind: 'focus', nodeIds: createdIds })
                        setSelectedIds([])
                      }}
                    >
                      上画布
                    </button>
                    <button
                      type="button"
                      className="fc-vbulk-btn is-danger"
                      onClick={() => {
                        const ids = [...selectedIds]
                        openConfirm({
                          title: `移出 ${ids.length} 项素材`,
                          message: '画布上已有快照不受影响。',
                          confirmLabel: '移出',
                          danger: true,
                          onConfirm: async () => {
                            await batchDeleteVaultNodes(ids)
                            setSelectedIds([])
                          },
                        })
                      }}
                    >
                      移出
                    </button>
                    <button
                      type="button"
                      className="fc-vbulk-btn"
                      onClick={() => setSelectedIds([])}
                    >
                      <SculptCloseIcon size={11} />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* 主体内容区（右键空白新建 + 左下角悬停媒体缩放条） */}
            <div
              className="fc-drawer-body"
              onMouseMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                setShowZoom(e.clientX - r.left < 220 && r.bottom - e.clientY < 64)
              }}
              onMouseLeave={() => setShowZoom(false)}
              onContextMenu={(e) => {
                if (vaultScope !== 'project') return
                if ((e.target as HTMLElement).closest('.fc-vault-card, .fc-vdoc-row, .fc-vfolder-head')) return
                openCtx(e, 'blank')
              }}
            >
              {vaultScope === 'personal' ? (
                !personalLoaded && personalAssets.length === 0 ? (
                  <div className="fc-vault-empty">
                    <span className="fc-vpersonal-empty-text">载入中…</span>
                  </div>
                ) : filteredPersonalAssets.length === 0 ? (
                  <div className="fc-vault-empty">
                    <SculptLibraryIcon size={26} />
                    <span className="fc-vpersonal-empty-text">
                      {qLower ? '未找到匹配常驻资产' : '还没有常驻资产'}
                    </span>
                    <Link to="/library?tab=assets" className="fc-vpersonal-link">
                      <span>管理常驻资产 ↗</span>
                    </Link>
                  </div>
                ) : (
                  <div
                    className="fc-vault-grid"
                    style={{ ['--fc-vcol-min' as string]: `${Math.round(134 * mediaScale)}px` }}
                  >
                    {filteredPersonalAssets.map((a) => renderPersonalAssetCard(a))}
                  </div>
                )
              ) : allMatchingLeaves.length === 0 && rootFolders.length === 0 ? (
                <div className="fc-vault-empty">
                  <SculptFolderIcon size={28} />
                  <div className="fc-vault-empty-acts">
                    <button type="button" className="fc-empty-chip" onClick={() => triggerUpload(null)}>
                      <SculptUploadIcon size={13} />
                      <span>上传</span>
                    </button>
                    <button type="button" className="fc-empty-chip" onClick={() => setVaultScope('personal')}>
                      <SculptLibraryIcon size={13} />
                      <span>常驻资产</span>
                    </button>
                  </div>
                </div>
              ) : vaultLayout === 'grid' ? (
                <div
                  className="fc-vault-grid"
                  style={{ ['--fc-vcol-min' as string]: `${Math.round(134 * mediaScale)}px` }}
                >
                  {allMatchingLeaves.map((m) => renderLeafCard(m, false))}
                </div>
              ) : (
                <div className="fc-vtree">
                  {rootLeaves.length > 0 && (
                    <div
                      className="fc-vault-grid"
                      style={{ ['--fc-vcol-min' as string]: `${Math.round(134 * mediaScale)}px` }}
                    >
                      {rootLeaves.map((m) => renderLeafCard(m, true))}
                    </div>
                  )}
                  {rootFolders.map(renderFolderSection)}
                </div>
              )}

              {/* 左下角隐形悬停缩放滑杆 */}
              <div className={`fc-vzoom-pill ${showZoom ? 'is-show' : ''}`}>
                <input
                  type="range"
                  className="fc-dark-slider"
                  min={75}
                  max={145}
                  step={5}
                  value={Math.round(mediaScale * 100)}
                  aria-label="缩放素材尺寸"
                  onChange={(e) => setMediaScale(Number(e.target.value) / 100)}
                />
                <span className="tabular">{Math.round(mediaScale * 100)}%</span>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* 右键并排二级浮层（Portal 至 body，完整覆盖旧版画布逻辑） */}
      {ctxMenu &&
        createPortal(
          <div className="fc-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 335 }} onClick={(e) => e.stopPropagation()}>
            <motion.div
              className="fc-ctx-menu"
              style={{ left: ctxMenu.x, top: ctxMenu.y, pointerEvents: 'auto' }}
              initial={{ opacity: 0, scale: 0.95, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {ctxMenu.kind === 'blank' && (
                <>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); setNameModal({ kind: 'new-folder', parentId: null, value: '' }) }}>
                    <span className="fc-ctx-left"><SculptFolderIcon size={14} /><span>新建分组</span></span>
                  </button>
                  <button type="button" className="fc-ctx-item" onClick={async () => { setCtxMenu(null); const c = await createVaultDoc('未命名文档', null, ''); if (c) setPreviewNodeId(c.id) }}>
                    <span className="fc-ctx-left"><SculptTextIcon size={14} /><span>新建文档</span></span>
                  </button>
                  <div className="fc-ctx-sep" />
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); triggerUpload(null) }}>
                    <span className="fc-ctx-left"><SculptUploadIcon size={14} /><span>上传本地</span></span>
                  </button>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); openWebcamCapture(null, 'vault') }}>
                    <span className="fc-ctx-left"><SculptCameraIcon size={14} /><span>录制视频</span></span>
                  </button>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); void openLibraryPicker(null) }}>
                    <span className="fc-ctx-left"><SculptLibraryIcon size={14} /><span>从资产库导入</span></span>
                  </button>
                </>
              )}

              {ctxMenu.kind === 'container' && ctxTarget && (
                <>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); setNameModal({ kind: 'rename', nodeId: ctxTarget.id, value: ctxTarget.title }) }}>
                    <span className="fc-ctx-left"><span>重命名</span></span>
                  </button>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); void duplicateVaultNode(ctxTarget.id) }}>
                    <span className="fc-ctx-left"><SculptCopyIcon size={13} /><span>创建副本</span></span>
                  </button>
                  <div className="fc-ctx-sep" />
                  <button type="button" className={`fc-ctx-item ${ctxMenu.flyout === 'new' ? 'is-open' : ''}`} onMouseEnter={() => setCtxMenu({ ...ctxMenu, flyout: 'new' })} onClick={() => setCtxMenu({ ...ctxMenu, flyout: 'new' })}>
                    <span className="fc-ctx-left"><SculptPlusIcon size={13} /><span>新建</span></span>
                    <SculptChevronIcon size={11} dir="right" />
                  </button>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); triggerUpload(ctxTarget.id) }}>
                    <span className="fc-ctx-left"><SculptUploadIcon size={13} /><span>上传至此</span></span>
                  </button>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); void openLibraryPicker(ctxTarget.id) }}>
                    <span className="fc-ctx-left"><SculptLibraryIcon size={13} /><span>资产库导入</span></span>
                  </button>
                  <button type="button" className={`fc-ctx-item ${ctxMenu.flyout === 'move' ? 'is-open' : ''}`} onMouseEnter={() => setCtxMenu({ ...ctxMenu, flyout: 'move' })} onClick={() => setCtxMenu({ ...ctxMenu, flyout: 'move' })}>
                    <span className="fc-ctx-left"><SculptFolderIcon size={13} /><span>移动到</span></span>
                    <SculptChevronIcon size={11} dir="right" />
                  </button>
                  <div className="fc-ctx-sep" />
                  <button
                    type="button"
                    className="fc-ctx-item is-danger"
                    onClick={() => {
                      setCtxMenu(null)
                      openConfirm({
                        title: `删除分组「${ctxTarget.title}」`,
                        message: '内部素材将同步移出，画布已有快照不受影响。',
                        confirmLabel: '删除',
                        danger: true,
                        onConfirm: async () => {
                          await deleteVaultNode(ctxTarget.id)
                        },
                      })
                    }}
                  >
                    <span className="fc-ctx-left"><SculptTrashIcon size={13} /><span>删除</span></span>
                  </button>
                </>
              )}

              {ctxMenu.kind === 'item' && ctxTarget && (
                <>
                  <button
                    type="button"
                    className="fc-ctx-item"
                    onClick={() => {
                      setCtxMenu(null)
                      const id = addSourceFromMaterial(ctxTarget)
                      requestCamera({ kind: 'focus', nodeIds: [id], restrained: true })
                    }}
                  >
                    <span className="fc-ctx-left"><SculptPlusIcon size={13} /><span>放入画布</span></span>
                  </button>
                  {getSingleRecipeSnapshot(ctxTarget) && (
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onClick={() => {
                        setCtxMenu(null)
                        rebuildRecipeOnCanvas(ctxTarget)
                      }}
                    >
                      <span className="fc-ctx-left"><SculptUndoIcon size={13} /><span>按配方重建</span></span>
                    </button>
                  )}
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); setPreviewNodeId(ctxTarget.id) }}>
                    <span className="fc-ctx-left"><SculptExpandIcon size={13} /><span>{ctxTarget.nodeType === 'DOCUMENT' ? '编辑文档' : '预览'}</span></span>
                  </button>
                  <div className="fc-ctx-sep" />
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); setNameModal({ kind: 'rename', nodeId: ctxTarget.id, value: ctxTarget.title }) }}>
                    <span className="fc-ctx-left"><span>重命名</span></span>
                  </button>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); void duplicateVaultNode(ctxTarget.id) }}>
                    <span className="fc-ctx-left"><SculptCopyIcon size={13} /><span>创建副本</span></span>
                  </button>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); void handleToggleLike(ctxTarget) }}>
                    <span className="fc-ctx-left"><SculptHeartIcon size={13} active={Boolean(ctxTarget.content?.liked)} /><span>{ctxTarget.content?.liked ? '取消喜欢' : '喜欢'}</span></span>
                  </button>
                  <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); handleDownloadNode(ctxTarget) }}>
                    <span className="fc-ctx-left"><SculptDownloadIcon size={13} /><span>下载</span></span>
                  </button>
                  <div className="fc-ctx-sep" />
                  <button type="button" className={`fc-ctx-item ${ctxMenu.flyout === 'move' ? 'is-open' : ''}`} onMouseEnter={() => setCtxMenu({ ...ctxMenu, flyout: 'move' })} onClick={() => setCtxMenu({ ...ctxMenu, flyout: 'move' })}>
                    <span className="fc-ctx-left"><SculptFolderIcon size={13} /><span>移动到</span></span>
                    <SculptChevronIcon size={11} dir="right" />
                  </button>
                  {ctxTarget.nodeType === 'ASSET' && (
                    <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); void saveVaultNodeToGlobalLibrary(ctxTarget.id) }}>
                      <span className="fc-ctx-left"><SculptArchiveIcon size={13} /><span>存到资产库</span></span>
                    </button>
                  )}
                  {getNodeModality(ctxTarget) === 'VIDEO' && (
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onClick={() => {
                        setCtxMenu(null)
                        const existing = nodes.find((n) => getVaultPointerId(n) === ctxTarget.id)
                        const nid = existing?.id || addSourceFromMaterial(ctxTarget)
                        sendNodesToTimeline([nid])
                      }}
                    >
                      <span className="fc-ctx-left"><SculptTimelineIcon size={13} /><span>送剪辑台</span></span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="fc-ctx-item"
                    onClick={() => {
                      const pos = { x: ctxMenu.x, y: ctxMenu.y }
                      setCtxMenu(null)
                      setInfoPop({ nodeId: ctxTarget.id, ...pos })
                    }}
                  >
                    <span className="fc-ctx-left"><span>规格信息</span></span>
                  </button>
                  <div className="fc-ctx-sep" />
                  <button
                    type="button"
                    className="fc-ctx-item is-danger"
                    onClick={() => {
                      setCtxMenu(null)
                      openConfirm({
                        title: `移出「${ctxTarget.title}」`,
                        message: '画布上已引用的快照不会被破坏。',
                        confirmLabel: '移出',
                        danger: true,
                        onConfirm: async () => {
                          await deleteVaultNode(ctxTarget.id)
                        },
                      })
                    }}
                  >
                    <span className="fc-ctx-left"><SculptTrashIcon size={13} /><span>移出</span></span>
                  </button>
                </>
              )}
            </motion.div>

            {/* 并排二级浮层（新建 / 移动到容器） */}
            {ctxMenu.flyout && ctxTarget && (
              <motion.div
                className="fc-ctx-menu"
                style={{
                  left:
                    ctxMenu.x + 210 > window.innerWidth - 206
                      ? Math.max(10, ctxMenu.x - 208)
                      : ctxMenu.x + 204,
                  top: Math.max(10, Math.min(ctxMenu.y, window.innerHeight - 260)),
                  maxHeight: '58vh',
                  overflowY: 'auto',
                  pointerEvents: 'auto',
                }}
                initial={{ opacity: 0, x: -6, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                transition={{ duration: 0.13 }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {ctxMenu.flyout === 'new' && (
                  <>
                    <button type="button" className="fc-ctx-item" onClick={() => { setCtxMenu(null); setNameModal({ kind: 'new-folder', parentId: ctxTarget.id, value: '' }) }}>
                      <span className="fc-ctx-left"><SculptFolderIcon size={13} /><span>子分组</span></span>
                    </button>
                    <button type="button" className="fc-ctx-item" onClick={async () => { setCtxMenu(null); const c = await createVaultDoc('未命名文档', ctxTarget.id, ''); if (c) setPreviewNodeId(c.id) }}>
                      <span className="fc-ctx-left"><SculptTextIcon size={13} /><span>空白文档</span></span>
                    </button>
                  </>
                )}

                {ctxMenu.flyout === 'move' && (
                  <>
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onClick={() => {
                        setCtxMenu(null)
                        void updateVaultNode(ctxTarget.id, { clearParent: true })
                      }}
                    >
                      <span>根目录</span>
                      {ctxTarget.parentId == null && <SculptCheckIcon size={12} />}
                    </button>
                    {allContainers
                      .filter((c) => c.node.id !== ctxTarget.id)
                      .map((c) => (
                        <button
                          key={c.node.id}
                          type="button"
                          className="fc-ctx-item"
                          onClick={() => {
                            setCtxMenu(null)
                            void updateVaultNode(ctxTarget.id, { parentId: c.node.id })
                            setCollapsedIds((prev) => ({ ...prev, [c.node.id]: false }))
                          }}
                        >
                          <span className="fc-ctx-left">
                            <SculptFolderIcon size={13} />
                            <span>{c.path.join(' / ')}</span>
                          </span>
                          {ctxTarget.parentId === c.node.id && <SculptCheckIcon size={12} />}
                        </button>
                      ))}
                  </>
                )}
              </motion.div>
            )}
          </div>,
          document.body,
        )}

      {/* 暗房规格信息气泡 */}
      {infoPop &&
        infoTarget &&
        createPortal(
          (() => {
            const take = getPrimaryTake(infoTarget)
            const model = findModelCatalogItem(take?.model)
            const parent = allContainers.find((c) => c.node.id === infoTarget.parentId)
            return (
              <div className="fc-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 340 }}>
                <motion.div
                  className="fc-info-pop"
                  style={{
                    left: Math.min(infoPop.x, window.innerWidth - 260),
                    top: Math.min(infoPop.y, window.innerHeight - 200),
                    pointerEvents: 'auto',
                  }}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.14 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="fc-info-head">{infoTarget.title}</div>
                  {model && (
                    <div className="fc-info-row">
                      <span>模型</span>
                      <span className="fc-info-brand">
                        <ModelBrandIcon vendor={model.vendor} modelId={model.id} size={14} />
                        <span>{model.shortName || model.name}</span>
                      </span>
                    </div>
                  )}
                  {(take?.aspectRatio || take?.resolution) && (
                    <div className="fc-info-row">
                      <span>规格</span>
                      <span className="tabular">{[take.aspectRatio, take.resolution].filter(Boolean).join(' · ')}</span>
                    </div>
                  )}
                  <div className="fc-info-row">
                    <span>位置</span>
                    <span>{parent ? parent.path.join(' / ') : '根目录'}</span>
                  </div>
                </motion.div>
              </div>
            )
          })(),
          document.body,
        )}

      {/* 新建分组 / 重命名暗房圆角弹窗（取代浏览器原生 window.prompt） */}
      {nameModal &&
        createPortal(
          <div className="fc-backdrop" onClick={() => setNameModal(null)}>
            <motion.div
              className="fc-modal"
              style={{ width: 360 }}
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="fc-modal-head">
                <strong>{nameModal.kind === 'new-folder' ? '新建分组' : '重命名'}</strong>
                <button type="button" className="fc-drawer-icon-btn" onClick={() => setNameModal(null)}>
                  <SculptCloseIcon size={13} />
                </button>
              </div>
              <div className="fc-modal-body">
                <input
                  className="fc-modal-input"
                  autoFocus
                  placeholder={nameModal.kind === 'new-folder' ? '分组名称' : '输入新名称'}
                  value={nameModal.value}
                  onChange={(e) => setNameModal({ ...nameModal, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submitNameModal()
                    if (e.key === 'Escape') setNameModal(null)
                  }}
                />
              </div>
              <div className="fc-modal-foot">
                <button type="button" className="fc-hdr-pill" onClick={() => setNameModal(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="fc-solid-cta"
                  disabled={!nameModal.value.trim()}
                  onClick={() => void submitNameModal()}
                >
                  确认
                </button>
              </div>
            </motion.div>
          </div>,
          document.body,
        )}

      {/* 个人资产库导入模态（参考旧版画布） */}
      {libModal &&
        createPortal(
          <div className="fc-backdrop" onClick={() => setLibModal(null)}>
            <motion.div
              className="fc-modal"
              style={{ width: 560 }}
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="fc-modal-head">
                <strong>从资产库导入</strong>
                <button type="button" className="fc-drawer-icon-btn" onClick={() => setLibModal(null)}>
                  <SculptCloseIcon size={13} />
                </button>
              </div>
              <div className="fc-modal-body fc-lib-grid">
                {libModal.loading ? (
                  <div className="fc-lib-empty">载入中…</div>
                ) : !libModal.items.length ? (
                  <div className="fc-lib-empty">暂无素材</div>
                ) : (
                  libModal.items.map((item) => {
                    const picked = libModal.picked.includes(item.id)
                    const kind = resolvePersonalAssetModality(item)
                    const url = personalAssetMediaUrl(item)
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`fc-lib-card ${picked ? 'is-on' : ''}`}
                        onClick={() =>
                          setLibModal((cur) =>
                            cur
                              ? {
                                  ...cur,
                                  picked: cur.picked.includes(item.id)
                                    ? cur.picked.filter((id) => id !== item.id)
                                    : [...cur.picked, item.id],
                                }
                              : null,
                          )
                        }
                      >
                        <span className="fc-lib-thumb">
                          {url && kind === 'IMAGE' ? (
                            <img src={resolveMediaUrl(url, { w: 256, kind: 'image' })} alt="" loading="lazy" decoding="async" />
                          ) : url && kind === 'VIDEO' ? (
                            <video src={url} muted playsInline preload="metadata" />
                          ) : (
                            renderModalityGlyph(kind, 16)
                          )}
                        </span>
                        <span className="fc-lib-name">{item.name}</span>
                        {picked && <SculptCheckIcon size={13} className="fc-lib-chk" />}
                      </button>
                    )
                  })
                )}
              </div>
              <div className="fc-modal-foot">
                <button type="button" className="fc-hdr-pill" onClick={() => setLibModal(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="fc-solid-cta"
                  disabled={!libModal.picked.length}
                  onClick={async () => {
                    const { picked, parentId } = libModal
                    setLibModal(null)
                    await importLibraryAssets(picked, parentId)
                  }}
                >
                  导入 {libModal.picked.length ? `(${libModal.picked.length})` : ''}
                </button>
              </div>
            </motion.div>
          </div>,
          document.body,
        )}

      {/* 素材单击暗房预览 / 文档就地编辑模态 */}
      {previewNode &&
        createPortal(
          <div className="fc-backdrop" onClick={() => setPreviewNodeId(null)}>
            <motion.div
              className="fc-modal fc-vpreview-modal"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="fc-modal-head">
                <strong>{previewNode.title}</strong>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="fc-hdr-pill"
                    style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                    onClick={() => {
                      const id = addSourceFromMaterial(previewNode)
                      setPreviewNodeId(null)
                      requestCamera({ kind: 'focus', nodeIds: [id] })
                    }}
                  >
                    <SculptPlusIcon size={12} />
                    <span>放入画布</span>
                  </button>
                  <button
                    type="button"
                    className="fc-drawer-icon-btn"
                    title="下载"
                    onClick={() => handleDownloadNode(previewNode)}
                  >
                    <SculptDownloadIcon size={14} />
                  </button>
                  <button
                    type="button"
                    className="fc-drawer-icon-btn"
                    onClick={() => setPreviewNodeId(null)}
                  >
                    <SculptCloseIcon size={13} />
                  </button>
                </div>
              </div>

              <div className="fc-vpreview-body">
                {previewNode.nodeType === 'DOCUMENT' ? (
                  <div className="fc-vpreview-doc">
                    <textarea
                      className="fc-vpreview-textarea"
                      value={docDraft}
                      placeholder="输入内容…"
                      onChange={(e) => setDocDraft(e.target.value)}
                    />
                    <div className="fc-vpreview-doc-foot">
                      <button
                        type="button"
                        className="fc-solid-cta"
                        disabled={savingDoc}
                        onClick={async () => {
                          setSavingDoc(true)
                          try {
                            await updateVaultNode(previewNode.id, {
                              content: { ...(previewNode.content || {}), markdown: docDraft },
                            })
                            showToast('已保存')
                          } finally {
                            setSavingDoc(false)
                          }
                        }}
                      >
                        {savingDoc ? '保存中…' : '保存'}
                      </button>
                    </div>
                  </div>
                ) : (() => {
                  const take = getPrimaryTake(previewNode)
                  const kind = getNodeModality(previewNode)
                  if (take?.url && kind === 'VIDEO') {
                    return <video className="fc-vpreview-media" src={resolveMediaUrl(take.url)} controls autoPlay loop playsInline />
                  }
                  if (take?.url && kind === 'IMAGE') {
                    return <img className="fc-vpreview-media" src={resolveMediaUrl(take.url)} alt={previewNode.title} />
                  }
                  if (take?.url && kind === 'AUDIO') {
                    return <audio src={resolveMediaUrl(take.url)} controls style={{ width: '80%' }} />
                  }
                  return <div className="fc-lib-empty">{renderModalityGlyph(kind, 32)}</div>
                })()}
              </div>
            </motion.div>
          </div>,
          document.body,
        )}
      {/* 常驻资产单击暗房预览模态 */}
      {previewPersonalAsset &&
        createPortal(
          <div className="fc-backdrop" onClick={() => setPreviewPersonalAsset(null)}>
            <motion.div
              className="fc-modal fc-vpreview-modal"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="fc-modal-head">
                <strong>{previewPersonalAsset.name}</strong>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="fc-hdr-pill"
                    style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                    onClick={() => {
                      summonPersonalAsset(previewPersonalAsset)
                      setPreviewPersonalAsset(null)
                    }}
                  >
                    <SculptPlusIcon size={12} />
                    <span>放入画布</span>
                  </button>
                  <button
                    type="button"
                    className="fc-drawer-icon-btn"
                    onClick={() => setPreviewPersonalAsset(null)}
                  >
                    <SculptCloseIcon size={13} />
                  </button>
                </div>
              </div>
              <div className="fc-vpreview-body">
                {(() => {
                  const kind = resolvePersonalAssetModality(previewPersonalAsset)
                  const url = personalAssetMediaUrl(previewPersonalAsset)
                  if (url && kind === 'VIDEO') {
                    return <video className="fc-vpreview-media" src={url} controls autoPlay loop playsInline />
                  }
                  if (url && kind === 'IMAGE') {
                    return <img className="fc-vpreview-media" src={url} alt={previewPersonalAsset.name} />
                  }
                  if (url && kind === 'AUDIO') {
                    return <audio src={url} controls style={{ width: '80%' }} />
                  }
                  return <div className="fc-lib-empty">{renderModalityGlyph(kind, 32)}</div>
                })()}
              </div>
            </motion.div>
          </div>,
          document.body,
        )}
    </>
  )
}
