import { useMemo, useState } from 'react'
import {
  BookmarkPlus,
  ChevronRight,
  Copy,
  Download,
  Folder,
  FolderInput,
  Heart,
  ListChecks,
  ListOrdered,
  MessagesSquare,
  Quote,
  Trash2,
} from 'lucide-react'
import { useWorkspaceStore } from './workspaceStore'
import { getPrimaryTake, isContainerType, type ChatRefItem, type WorkspaceNode, type WorkspaceTake } from './types'
import { clampFixedMenuPos } from './menuPosition'

export interface ResourceContextMenuState {
  x: number
  y: number
  node: WorkspaceNode
  take?: WorkspaceTake
}

async function triggerDownloadUrl(url: string, filename: string) {
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error('fetch failed')
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(blobUrl)
  } catch {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }
}

function triggerDownloadText(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const blobUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(blobUrl)
}

export default function ResourceContextMenu({
  menu,
  onClose,
}: {
  menu: ResourceContextMenuState | null
  onClose: () => void
}) {
  const {
    nodes,
    selectedIds,
    addChatRef,
    addNodesToChat,
    startNewChatWithNodes,
    startNewChatWithRef,
    deleteNodes,
    duplicateNode,
    setFavoriteTake,
    updateNode,
    createNode,
    toggleSelectId,
    openConfirm,
  } = useWorkspaceStore()

  const [moveSubOpen, setMoveSubOpen] = useState(false)

  const containers = useMemo(
    () =>
      nodes
        .filter((n) => isContainerType(n.nodeType))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [nodes],
  )

  if (!menu) return null

  const { node } = menu
  const specificTake = menu.take
  const activeTake = specificTake ?? getPrimaryTake(node) ?? undefined
  const isSpecificTakeInMulti = Boolean(specificTake && node.takes.length > 1)
  const isFav = Boolean(activeTake && node.favoriteTakeId === activeTake.id)
  const targetIds = !isSpecificTakeInMulti && selectedIds.includes(node.id) && selectedIds.length > 1
    ? selectedIds
    : [node.id]
  const canDownload = Boolean(activeTake?.url || node.nodeType === 'DOCUMENT')
  const displayTitle = specificTake ? `${node.title} · ${specificTake.name}` : node.title

  const menuW = 198
  const { left, top, flipSubLeft } = clampFixedMenuPos({
    anchorX: menu.x,
    anchorY: menu.y,
    menuWidth: menuW,
    menuHeight: 320,
  })

  const closeAll = () => {
    setMoveSubOpen(false)
    onClose()
  }

  const buildTakeChatRef = (t: WorkspaceTake): ChatRefItem => ({
    key: `node-${node.id}-${t.id}`,
    nodeId: node.id,
    takeId: t.id,
    title: `${node.title} · ${t.name}`,
    kind: t.kind,
    fileRef: t.fileRef,
    url: t.url,
    snippet: node.description || undefined,
  })

  const handleAddToChat = () => {
    if (specificTake) {
      addChatRef(buildTakeChatRef(specificTake))
    } else {
      addNodesToChat(targetIds)
    }
    closeAll()
  }

  const handleStartNewSession = () => {
    if (specificTake) {
      startNewChatWithRef(buildTakeChatRef(specificTake), specificTake.name || node.title)
    } else {
      startNewChatWithNodes(targetIds, node.title)
    }
    closeAll()
  }

  const handleDelete = () => {
    closeAll()
    if (isSpecificTakeInMulti && specificTake) {
      openConfirm({
        title: '确认删除资源',
        message: `确定要删除「${displayTitle}」吗？删除后无法恢复。`,
        confirmLabel: '确认删除',
        danger: true,
        onConfirm: async () => {
          const nextTakes = node.takes.filter((t) => t.id !== specificTake.id)
          const nextFav = node.favoriteTakeId === specificTake.id ? (nextTakes[0]?.id ?? '') : (node.favoriteTakeId ?? undefined)
          await updateNode(node.id, { takes: nextTakes, favoriteTakeId: nextFav })
        },
      })
      return
    }
    openConfirm({
      title: targetIds.length > 1 ? `确认删除 ${targetIds.length} 项资源` : '确认删除资源',
      message: targetIds.length > 1
        ? `确定要删除选中的 ${targetIds.length} 项资源吗？删除后无法恢复。`
        : `确定要删除「${displayTitle}」吗？删除后无法恢复。`,
      confirmLabel: '确认删除',
      danger: true,
      onConfirm: async () => {
        await deleteNodes(targetIds)
      },
    })
  }

  const handleDuplicate = async () => {
    if (isSpecificTakeInMulti && specificTake) {
      const cloned: WorkspaceTake = {
        ...specificTake,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: `${specificTake.name} 副本`,
        createdAt: new Date().toISOString(),
      }
      await updateNode(node.id, { takes: [...node.takes, cloned] })
    } else {
      await duplicateNode(node.id)
    }
  }

  const handleDownload = () => {
    if (activeTake?.url) {
      const extFromUrl = activeTake.url.split('?')[0].match(/\.[a-zA-Z0-9]{2,5}$/)?.[0] || ''
      const baseName = `${node.title}${activeTake.name ? `_${activeTake.name}` : ''}`.replace(/[\\/:*?"<>|]/g, '_')
      void triggerDownloadUrl(activeTake.url, `${baseName}${extFromUrl}`)
    } else if (node.nodeType === 'DOCUMENT') {
      const md = String(node.content?.markdown || node.description || '')
      const baseName = node.title.replace(/[\\/:*?"<>|]/g, '_')
      triggerDownloadText(md, `${baseName}.md`)
    }
    closeAll()
  }

  const handleToggleFavorite = () => {
    if (!activeTake) {
      closeAll()
      return
    }
    if (isFav) {
      void updateNode(node.id, { favoriteTakeId: '' })
    } else {
      void setFavoriteTake(node.id, activeTake.id)
    }
    closeAll()
  }

  const handleMoveTo = async (targetParentId: number | null) => {
    if (isSpecificTakeInMulti && specificTake) {
      const targetContainer = targetParentId != null ? nodes.find((n) => n.id === targetParentId) : null
      const movedTake: WorkspaceTake = {
        ...specificTake,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      }
      await createNode({
        parentId: targetParentId,
        nodeType: 'ASSET',
        scopeCategory: targetContainer?.scopeCategory ?? node.scopeCategory,
        mediaKind: specificTake.kind === 'VIDEO' ? 'VIDEO' : specificTake.kind === 'AUDIO' || specificTake.kind === 'MUSIC' ? 'AUDIO' : 'IMAGE',
        title: specificTake.name || node.title,
        description: node.description ?? undefined,
        takes: [movedTake],
      })
      const remainTakes = node.takes.filter((t) => t.id !== specificTake.id)
      const nextFav = node.favoriteTakeId === specificTake.id ? (remainTakes[0]?.id ?? '') : (node.favoriteTakeId ?? undefined)
      await updateNode(node.id, { takes: remainTakes, favoriteTakeId: nextFav })
      return
    }
    for (const id of targetIds) {
      if (targetParentId === null) {
        await updateNode(id, { clearParent: true })
      } else {
        await updateNode(id, { parentId: targetParentId })
      }
    }
  }

  const handleSaveToLibrary = async () => {
    if (node.nodeType === 'ASSET') {
      const takesToSave = activeTake
        ? [{ ...activeTake, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }]
        : node.takes.map((t) => ({ ...t, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }))
      await createNode({
        parentId: null,
        nodeType: 'ASSET',
        scopeCategory: 'MEDIA',
        mediaKind: activeTake?.kind === 'VIDEO' ? 'VIDEO' : activeTake?.kind === 'AUDIO' || activeTake?.kind === 'MUSIC' ? 'AUDIO' : node.mediaKind,
        title: `${specificTake ? `${node.title} · ${specificTake.name}` : node.title} · 资产库`,
        description: node.description ?? undefined,
        takes: takesToSave,
        recipes: node.recipes,
      })
    } else {
      await createNode({
        parentId: null,
        nodeType: node.nodeType,
        scopeCategory: 'MEDIA',
        mediaKind: node.mediaKind,
        title: `${node.title} · 资产库`,
        description: node.description ?? undefined,
        content: node.content,
      })
    }
  }

  return (
    <>
      <div
        style={{ position: 'fixed', inset: 0, zIndex: 190 }}
        onClick={closeAll}
        onContextMenu={(e) => {
          e.preventDefault()
          closeAll()
        }}
      />
      <div
        className="fws-menu"
        style={{ left, top, minWidth: menuW }}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <button
          className="fws-menu-item"
          onMouseEnter={() => setMoveSubOpen(false)}
          onClick={handleAddToChat}
        >
          <Quote size={14} />
          <span className="fws-menu-item-label">添加到对话</span>
        </button>

        <button
          className="fws-menu-item"
          onMouseEnter={() => setMoveSubOpen(false)}
          onClick={handleStartNewSession}
        >
          <MessagesSquare size={14} />
          <span className="fws-menu-item-label">由此开启新会话</span>
        </button>

        <div className="fws-menu-sep" />

        <button
          className="fws-menu-item is-danger"
          onMouseEnter={() => setMoveSubOpen(false)}
          onClick={handleDelete}
        >
          <Trash2 size={14} />
          <span className="fws-menu-item-label">
            删除{targetIds.length > 1 ? ` (${targetIds.length})` : ''}
          </span>
        </button>

        <button
          className="fws-menu-item"
          onMouseEnter={() => setMoveSubOpen(false)}
          onClick={() => {
            void handleDuplicate()
            closeAll()
          }}
        >
          <Copy size={14} />
          <span className="fws-menu-item-label">创建副本</span>
        </button>

        <div className="fws-menu-sep" />

        <button
          className="fws-menu-item"
          disabled={!canDownload}
          style={!canDownload ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
          onMouseEnter={() => setMoveSubOpen(false)}
          onClick={handleDownload}
        >
          <Download size={14} />
          <span className="fws-menu-item-label">下载</span>
        </button>

        <button
          className="fws-menu-item"
          disabled={!activeTake}
          style={!activeTake ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
          onMouseEnter={() => setMoveSubOpen(false)}
          onClick={handleToggleFavorite}
        >
          <Heart
            size={14}
            fill={isFav ? 'var(--ws-emerald, #22c55e)' : 'none'}
            style={isFav ? { color: 'var(--ws-emerald, #22c55e)' } : undefined}
          />
          <span className="fws-menu-item-label">{isFav ? '已喜欢' : '喜欢'}</span>
        </button>

        <button
          className="fws-menu-item"
          onMouseEnter={() => setMoveSubOpen(false)}
          onClick={() => {
            toggleSelectId(node.id, true)
            closeAll()
          }}
        >
          <ListChecks size={14} />
          <span className="fws-menu-item-label">多选</span>
        </button>

        <div className="fws-menu-sep" />

        <div
          className="fws-menu-sub-wrap"
          onMouseEnter={() => setMoveSubOpen(true)}
        >
          <button
            className={`fws-menu-item ${moveSubOpen ? 'is-active' : ''}`}
            onClick={() => setMoveSubOpen((v) => !v)}
          >
            <FolderInput size={14} />
            <span className="fws-menu-item-label">移动到分组或序列</span>
            <ChevronRight size={13} style={{ color: 'var(--ws-text-3)' }} />
          </button>
          {moveSubOpen && (
            <div className={`fws-menu-submenu ${flipSubLeft ? 'is-left' : ''}`}>
              {node.parentId != null && (
                <button
                  className="fws-menu-item"
                  onClick={() => {
                    void handleMoveTo(null)
                    closeAll()
                  }}
                >
                  <Folder size={13.5} style={{ color: 'var(--ws-text-3)' }} />
                  <span className="fws-menu-item-label">移至项目根目录</span>
                </button>
              )}
              {containers.filter((c) => c.id !== node.parentId).length > 0 ? (
                containers
                  .filter((c) => c.id !== node.parentId)
                  .map((target) => (
                    <button
                      key={target.id}
                      className="fws-menu-item"
                      onClick={() => {
                        void handleMoveTo(target.id)
                        closeAll()
                      }}
                    >
                      {target.nodeType === 'SEQUENCE' ? (
                        <ListOrdered size={13.5} style={{ color: 'var(--ws-accent)' }} />
                      ) : (
                        <Folder size={13.5} style={{ color: 'var(--ws-amber)' }} />
                      )}
                      <span className="fws-menu-item-label">{target.title}</span>
                    </button>
                  ))
              ) : (
                <div style={{ padding: '6px 9px', fontSize: 11.5, color: 'var(--ws-text-3)' }}>
                  暂无其他分组或序列
                </div>
              )}
            </div>
          )}
        </div>

        <button
          className="fws-menu-item"
          onMouseEnter={() => setMoveSubOpen(false)}
          onClick={() => {
            void handleSaveToLibrary()
            closeAll()
          }}
        >
          <BookmarkPlus size={14} />
          <span className="fws-menu-item-label">保存到资产库</span>
        </button>
      </div>
    </>
  )
}
