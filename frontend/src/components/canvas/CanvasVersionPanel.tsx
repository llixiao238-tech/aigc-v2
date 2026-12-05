/* 画布历史版本（CV-01）：列出服务端留存的历史快照，支持手动备份与一键回滚。
   恢复后重新拉取画布上下文，保证前端状态与服务端一致。 */

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { History, RotateCcw, Save } from 'lucide-react'
import { api } from '../../api/client'
import { feedback } from '../ui/feedback'
import { useToast } from '../Toast'
import { useCanvasStore } from './canvasStore'

export interface CanvasVersionItem {
  id: number
  layoutVersion?: number
  title?: string
  label?: string
  createdAt?: string
  size?: number
}

function formatTime(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('zh-CN', { hour12: false })
}

export default function CanvasVersionPanel({
  canvasKey,
  open,
  onClose,
}: {
  canvasKey: string
  open: boolean
  onClose: () => void
}) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const { data: versions = [], isLoading } = useQuery({
    queryKey: ['canvas-versions', canvasKey],
    queryFn: () => api<CanvasVersionItem[]>(`/api/workshop/canvas-layouts/history?canvasKey=${encodeURIComponent(canvasKey)}`),
    enabled: open && Boolean(canvasKey),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['canvas-versions', canvasKey] })

  const handleSnapshot = async () => {
    setBusy(true)
    setError('')
    try {
      await api('/api/workshop/canvas-layouts/snapshot', {
        method: 'POST',
        body: JSON.stringify({ canvasKey, label: `手动备份 ${new Date().toLocaleString('zh-CN', { hour12: false })}` }),
      })
      toast.success('已保存当前版本快照')
      refresh()
    } catch (err: any) {
      setError(err?.message || '备份失败')
    } finally {
      setBusy(false)
    }
  }

  const handleRestore = async (version: CanvasVersionItem) => {
    const ok = await feedback.confirm({
      title: '回滚版本',
      message: `回滚到「${version.label || formatTime(version.createdAt)}」？当前画布会先自动备份，可再次恢复。`,
    })
    if (!ok) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await api(`/api/workshop/canvas-layouts/history/${version.id}/restore`, { method: 'POST' })
      const state = useCanvasStore.getState()
      await state.loadContext(state.hydratedProjectId ?? undefined)
      toast.success('已回滚到该历史版本')
      refresh()
      onClose()
    } catch (err: any) {
      setError(err?.message || '回滚失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-overlay"
          onClick={(e) => e.target === e.currentTarget && onClose()}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          style={{ zIndex: 400 }}
          data-canvas-no-zoom
        >
          <motion.div
            className="modal"
            style={{ width: 'min(560px, 94vw)', padding: 20 }}
            onClick={(e) => e.stopPropagation()}
            initial={{ scale: 0.94, y: 12, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.96, y: 8, opacity: 0 }}
            transition={{ type: 'spring', damping: 24, stiffness: 300 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <History size={16} color="var(--accent)" />
                <span style={{ fontWeight: 600, fontSize: 15 }}>画布历史版本</span>
              </div>
              <button className="btn btn-secondary" style={{ height: 30, padding: '0 10px', fontSize: 12 }} disabled={busy} onClick={handleSnapshot}>
                <Save size={13} /> 备份当前
              </button>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-secondary)' }}>
              系统在保存画布时自动留存快照（每块画布最多 30 份）。回滚前会先备份当前内容，因此回滚本身也可撤销。
            </p>

            {error && (
              <div style={{ marginBottom: 10, fontSize: 12, color: 'var(--error)' }}>{error}</div>
            )}

            {isLoading ? (
              <div style={{ padding: '20px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>加载中…</div>
            ) : versions.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
                还没有历史版本，编辑并保存画布后会自动生成。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto' }}>
                {versions.map((v) => (
                  <div
                    key={v.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-tertiary)',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                      <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {v.label || `版本 v${v.layoutVersion ?? '?'}`}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                        {formatTime(v.createdAt)}
                        {v.size ? ` · ${(v.size / 1024).toFixed(1)} KB` : ''}
                      </span>
                    </div>
                    <button
                      className="btn btn-secondary"
                      style={{ height: 30, padding: '0 10px', fontSize: 12, flexShrink: 0 }}
                      disabled={busy}
                      onClick={() => handleRestore(v)}
                    >
                      <RotateCcw size={13} /> 恢复
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="btn btn-primary" onClick={onClose}>
                关闭
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
