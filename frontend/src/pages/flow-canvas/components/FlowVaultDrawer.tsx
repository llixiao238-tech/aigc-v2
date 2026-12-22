import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Download,
  FileText,
  Film,
  FolderPlus,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Music,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import {
  getNodeModality,
  getPrimaryTake,
  getSingleRecipeSnapshot,
  isContainerType,
} from '../../workspace/types'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import { getVaultPointerId } from '../utils/nodeDerivation'

export default function FlowVaultDrawer() {
  const {
    projectId,
    materials,
    uploadToVault,
    createVaultFolder,
    deleteVaultNode,
  } = useCanvasVaultStore()
  const { addSourceFromMaterial, rebuildRecipeOnCanvas, nodes, requestCamera } = useCanvasGraphStore()
  const {
    vaultDrawerOpen,
    setVaultDrawerOpen,
    vaultLayout,
    setVaultLayout,
    vaultSearch,
    setVaultSearch,
    vaultFolderId,
    setVaultFolderId,
    vaultHighlightId,
    openConfirm,
    showToast,
  } = useCanvasUiStore()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [folderName, setFolderName] = useState('')

  useEffect(() => {
    if (!vaultDrawerOpen || vaultHighlightId == null) return
    const timer = window.requestAnimationFrame(() => {
      const el = document.getElementById(`fc_vault_${vaultHighlightId}`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    return () => window.cancelAnimationFrame(timer)
  }, [vaultDrawerOpen, vaultHighlightId])

  const folders = useMemo(
    () => materials.filter((m) => isContainerType(m.nodeType)),
    [materials],
  )

  const onCanvasMatIds = useMemo(
    () => new Set(nodes.map((n) => getVaultPointerId(n)).filter((id): id is number => id != null)),
    [nodes],
  )

  const filteredItems = useMemo(() => {
    const q = vaultSearch.trim().toLowerCase()
    return materials.filter((m) => {
      if (isContainerType(m.nodeType)) return false
      if (vaultFolderId != null && m.parentId !== vaultFolderId) return false
      if (q && !m.title.toLowerCase().includes(q)) return false
      return true
    })
  }, [materials, vaultFolderId, vaultSearch])

  if (!vaultDrawerOpen) return null

  const handleUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    for (const f of files) {
      await uploadToVault(f, vaultFolderId)
    }
  }

  const handleCreateFolder = async () => {
    const clean = folderName.trim()
    setNewFolderOpen(false)
    setFolderName('')
    if (!clean) return
    await createVaultFolder(clean, null)
  }

  const handleExportZip = () => {
    if (!projectId) return
    const token = localStorage.getItem('token') || ''
    const url = `/api/workshop/projects/${projectId}/workspace/export-project${
      token ? `?token=${encodeURIComponent(token)}` : ''
    }`
    window.open(url, '_blank')
  }

  return (
    <aside className="fc-side-drawer" aria-label="项目正式素材">
      <div className="fc-drawer-head">
        <div>
          <div className="fc-drawer-title">项目正式素材</div>
          <div className="fc-drawer-sub">正式资产库 · 拖入画布即独立副本（保留定位指针）</div>
        </div>
        <button
          type="button"
          className="fc-back-btn"
          style={{ width: 28, height: 28 }}
          aria-label="关闭素材抽屉"
          onClick={() => setVaultDrawerOpen(false)}
        >
          <X size={14} />
        </button>
      </div>

      <div className="fc-drawer-toolbar">
        <input
          className="fc-drawer-search"
          placeholder="检索正式素材…"
          value={vaultSearch}
          onChange={(e) => setVaultSearch(e.target.value)}
        />
        <button
          type="button"
          className="fc-back-btn"
          style={{ width: 32, height: 32 }}
          title="上传本地素材入库"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={14} />
        </button>
        <button
          type="button"
          className="fc-back-btn"
          style={{ width: 32, height: 32 }}
          title="新建分组"
          onClick={() => setNewFolderOpen((v) => !v)}
        >
          <FolderPlus size={14} />
        </button>
        <button
          type="button"
          className="fc-back-btn"
          style={{ width: 32, height: 32 }}
          title={vaultLayout === 'grid' ? '切换列表视图' : '切换宫格视图'}
          onClick={() => setVaultLayout(vaultLayout === 'grid' ? 'list' : 'grid')}
        >
          {vaultLayout === 'grid' ? <List size={14} /> : <LayoutGrid size={14} />}
        </button>
        <button
          type="button"
          className="fc-back-btn"
          style={{ width: 32, height: 32 }}
          title="打包下载项目正式素材 ZIP"
          onClick={handleExportZip}
        >
          <Download size={14} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,video/*,audio/*"
          style={{ display: 'none' }}
          onChange={handleUploadChange}
        />
      </div>

      {newFolderOpen && (
        <div className="fc-drawer-toolbar" style={{ paddingTop: 8, paddingBottom: 8 }}>
          <input
            className="fc-drawer-search"
            placeholder="输入新文件夹名，回车创建"
            value={folderName}
            autoFocus
            onChange={(e) => setFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreateFolder()
              if (e.key === 'Escape') setNewFolderOpen(false)
            }}
          />
          <button type="button" className="fc-mini-pill is-on" onClick={() => void handleCreateFolder()}>
            创建
          </button>
        </div>
      )}

      {folders.length > 0 && (
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '8px 14px',
            overflowX: 'auto',
            borderBottom: '1px solid var(--fc-bd-hair)',
          }}
        >
          <button
            type="button"
            className={`fc-mini-pill ${vaultFolderId == null ? 'is-on' : ''}`}
            onClick={() => setVaultFolderId(null)}
          >
            全部
          </button>
          {folders.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`fc-mini-pill ${vaultFolderId === f.id ? 'is-on' : ''}`}
              onClick={() => setVaultFolderId(f.id)}
            >
              {f.title}
            </button>
          ))}
        </div>
      )}

      <div className="fc-drawer-body">
        {filteredItems.length === 0 ? (
          <div style={{ padding: '44px 12px', textAlign: 'center', color: 'var(--fc-ink-3)', fontSize: 13 }}>
            暂无正式素材。画布满意成品可右键或语音「存进素材库」，或点击上方上传按钮导入。
          </div>
        ) : vaultLayout === 'grid' ? (
          <div className="fc-vault-grid">
            {filteredItems.map((mat) => {
              const take = getPrimaryTake(mat)
              const kind = getNodeModality(mat)
              const snap = getSingleRecipeSnapshot(mat)
              const inCanvas = onCanvasMatIds.has(mat.id)
              return (
                <div
                  key={mat.id}
                  id={`fc_vault_${mat.id}`}
                  className={`fc-vault-card ${vaultHighlightId === mat.id ? 'is-located' : ''}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-flow-material', String(mat.id))
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                >
                  <div className="fc-vault-thumb">
                    {take?.url && kind === 'VIDEO' ? (
                      <video src={resolveMediaUrl(take.url)} muted playsInline preload="metadata" />
                    ) : take?.url && kind === 'IMAGE' ? (
                      <img src={resolveMediaUrl(take.url)} alt={mat.title} loading="lazy" />
                    ) : kind === 'AUDIO' ? (
                      <Music size={22} color="var(--fc-ink-3)" />
                    ) : kind === 'DOCUMENT' ? (
                      <FileText size={22} color="var(--fc-ink-3)" />
                    ) : (
                      <ImageIcon size={22} color="var(--fc-ink-3)" />
                    )}
                  </div>
                  <div className="fc-vault-meta">
                    <span className="fc-vault-name" title={mat.title}>
                      {mat.title}
                    </span>
                    <div style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="fc-mini-pill"
                        style={{ padding: '0 6px' }}
                        title="放入画布"
                        onClick={() => {
                          const id = addSourceFromMaterial(mat)
                          requestCamera({ kind: 'focus', nodeIds: [id] })
                          showToast(`已放到画布：${mat.title}`)
                        }}
                      >
                        <Plus size={11} />
                      </button>
                      {snap && (
                        <button
                          type="button"
                          className="fc-mini-pill"
                          style={{ padding: '0 6px' }}
                          title="按配方快照在画布重建工具链"
                          onClick={() => rebuildRecipeOnCanvas(mat)}
                        >
                          <RotateCcw size={11} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="fc-mini-pill"
                        style={{ padding: '0 6px' }}
                        title="移出正式素材库"
                        onClick={() =>
                          openConfirm({
                            title: '移出正式素材库',
                            message: `确认将「${mat.title}」移出正式素材库？画布中已引用的快照不会被破坏。`,
                            confirmLabel: '移出',
                            danger: true,
                            onConfirm: async () => {
                              await deleteVaultNode(mat.id)
                            },
                          })
                        }
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                  {inCanvas && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 6,
                        left: 6,
                        fontSize: 10,
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: 'rgba(6,6,6,0.78)',
                        border: '1px solid rgba(255,255,255,0.22)',
                        color: '#ffffff',
                      }}
                    >
                      在画布
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {filteredItems.map((mat) => {
              const kind = getNodeModality(mat)
              const snap = getSingleRecipeSnapshot(mat)
              return (
                <div
                  key={mat.id}
                  id={`fc_vault_${mat.id}`}
                  className={vaultHighlightId === mat.id ? 'fc-vault-row is-located' : 'fc-vault-row'}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-flow-material', String(mat.id))
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'var(--fc-elevated)',
                    border: '1px solid var(--fc-bd-hair)',
                    cursor: 'grab',
                  }}
                >
                  {kind === 'VIDEO' ? (
                    <Film size={14} color="var(--fc-ink-2)" />
                  ) : kind === 'AUDIO' ? (
                    <Music size={14} color="var(--fc-ink-2)" />
                  ) : kind === 'DOCUMENT' ? (
                    <FileText size={14} color="var(--fc-ink-2)" />
                  ) : (
                    <ImageIcon size={14} color="var(--fc-ink-2)" />
                  )}
                  <span className="fc-vault-name" style={{ flex: 1 }}>
                    {mat.title}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--fc-ink-3)', fontFamily: 'var(--fc-font-mono)' }}>
                    m{mat.id}
                  </span>
                  <button
                    type="button"
                    className="fc-mini-pill"
                    onClick={() => {
                      const id = addSourceFromMaterial(mat)
                      requestCamera({ kind: 'focus', nodeIds: [id] })
                    }}
                  >
                    上画布
                  </button>
                  {snap && (
                    <button
                      type="button"
                      className="fc-mini-pill"
                      title="按配方重建"
                      onClick={() => rebuildRecipeOnCanvas(mat)}
                    >
                      重建
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </aside>
  )
}
