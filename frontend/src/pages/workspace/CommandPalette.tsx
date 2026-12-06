import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Box,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  LayoutGrid,
  List,
  ListOrdered,
  Map as CanvasIcon,
  MessageSquare,
  Plus,
  Search,
} from 'lucide-react'
import { useWorkspaceStore } from './workspaceStore'

interface CommandItem {
  id: string
  group: string
  label: string
  hint?: string
  icon: React.ReactNode
  run: () => void
}

/**
 * 工作室级 ⌘K / Ctrl+K 全局命令面板（黄金焦点位 14vh，支持实时模糊过滤与 ↑↓ Enter 键盘直达）
 */
export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    nodes,
    setViewMode,
    toggleTimeline,
    toggleChat,
    openPreview,
    createNode,
    autoArrangeCanvas,
  } = useWorkspaceStore()

  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)

  useEffect(() => {
    if (open) {
      setQuery('')
      setCursor(0)
    }
  }, [open])

  const items = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      { id: 'v-list', group: '视图切换', label: '切换到列表视图（分镜工作表）', hint: '列表', icon: <List size={14} />, run: () => setViewMode('list') },
      { id: 'v-grid', group: '视图切换', label: '切换到宫格视图（瀑布流/方格）', hint: '宫格', icon: <LayoutGrid size={14} />, run: () => setViewMode('grid') },
      { id: 'v-canvas', group: '视图切换', label: '切换到纯二维资源画布', hint: '画布', icon: <CanvasIcon size={14} />, run: () => setViewMode('canvas') },
      { id: 'p-timeline', group: '面板开关', label: '展开 / 收起底部多轨剪辑台', hint: '剪辑', icon: <Film size={14} />, run: () => toggleTimeline() },
      { id: 'p-chat', group: '面板开关', label: '展开 / 收起右侧 Agent 对话栏', hint: '对话', icon: <MessageSquare size={14} />, run: () => toggleChat() },
      { id: 'c-seq', group: '快速新建', label: '新建分镜序列', icon: <Plus size={14} />, run: () => void createNode({ nodeType: 'SEQUENCE', scopeCategory: 'STORYBOARD', title: '新建分镜序列' }) },
      { id: 'c-doc', group: '快速新建', label: '新建 Markdown 文档', icon: <FileText size={14} />, run: () => void createNode({ nodeType: 'DOCUMENT', scopeCategory: 'DOC', title: '新建文档' }) },
      { id: 'c-3d', group: '快速新建', label: '新建 3D 导演台场景', icon: <Box size={14} />, run: () => void createNode({ nodeType: 'SCENE_3D', scopeCategory: 'MEDIA', title: '新建 3D 导演台场景' }) },
      { id: 'a-arrange', group: '画布整理', label: '按分类一键整理画布', icon: <LayoutGrid size={14} />, run: () => { setViewMode('canvas'); void autoArrangeCanvas('category') } },
    ]

    const nodeItems: CommandItem[] = nodes.map((n) => ({
      id: `node-${n.id}`,
      group: '定位项目节点',
      label: n.title,
      hint: n.nodeType,
      icon:
        n.nodeType === 'GROUP' ? <Folder size={14} /> :
        n.nodeType === 'SEQUENCE' ? <ListOrdered size={14} /> :
        n.nodeType === 'DOCUMENT' ? <FileText size={14} /> :
        n.nodeType === 'SCENE_3D' ? <Box size={14} /> :
        n.nodeType === 'EDIT' ? <Film size={14} /> :
        <ImageIcon size={14} />,
      run: () => openPreview(n.id),
    }))

    const all = [...actions, ...nodeItems]
    const q = query.trim().toLowerCase()
    if (!q) return all.slice(0, 14)
    return all.filter((it) => `${it.label} ${it.group} ${it.hint || ''}`.toLowerCase().includes(q)).slice(0, 16)
  }, [nodes, query, setViewMode, toggleTimeline, toggleChat, openPreview, createNode, autoArrangeCanvas])

  useEffect(() => {
    setCursor(0)
  }, [query])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setCursor((c) => (items.length ? (c + 1) % items.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setCursor((c) => (items.length ? (c - 1 + items.length) % items.length : 0))
      } else if (e.key === 'Enter' && items[cursor]) {
        e.preventDefault()
        items[cursor].run()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, items, cursor, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fws-cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
        >
          <motion.div
            className="fws-cmd-panel"
            initial={{ opacity: 0, scale: 0.96, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="fws-cmd-input-row">
              <Search size={15} style={{ color: 'var(--ws-text-3)' }} />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    e.stopPropagation()
                    onClose()
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    e.stopPropagation()
                    setCursor((c) => (items.length ? (c + 1) % items.length : 0))
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    e.stopPropagation()
                    setCursor((c) => (items.length ? (c - 1 + items.length) % items.length : 0))
                  } else if (e.key === 'Enter' && items[cursor]) {
                    e.preventDefault()
                    e.stopPropagation()
                    items[cursor].run()
                    onClose()
                  }
                }}
                placeholder="搜索分镜、角色、文档，或输入视图/新建指令..."
              />
              <span className="fws-kbd">ESC</span>
            </div>

            <div className="fws-cmd-list">
              {items.length === 0 ? (
                <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--ws-text-3)', fontSize: 12 }}>
                  未找到匹配的命令或项目节点
                </div>
              ) : (
                items.map((it, idx) => (
                  <button
                    key={it.id}
                    className={`fws-cmd-item ${idx === cursor ? 'is-active' : ''}`}
                    onMouseEnter={() => setCursor(idx)}
                    onClick={() => {
                      it.run()
                      onClose()
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                      <span style={{ color: idx === cursor ? 'var(--ws-accent)' : 'var(--ws-text-3)', display: 'inline-flex' }}>
                        {it.icon}
                      </span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {it.label}
                      </span>
                    </span>
                    <span className="fws-kbd">{it.hint || it.group}</span>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
