import { useState } from 'react'
import { Plus, RotateCcw, X } from 'lucide-react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'

function fmtTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export default function VersionHistoryDrawer() {
  const { versions, version, createSnapshot, restoreVersion } = useCanvasGraphStore()
  const { historyDrawerOpen, setHistoryDrawerOpen, openConfirm } = useCanvasUiStore()
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)

  if (!historyDrawerOpen) return null

  const handleSave = async () => {
    setBusy(true)
    try {
      await createSnapshot(label.trim() || `快照 v${version}`, 'MANUAL')
      setLabel('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <aside className="fc-side-drawer" aria-label="画布版本历史">
      <div className="fc-drawer-head">
        <div>
          <div className="fc-drawer-title">画布版本历史</div>
          <div className="fc-drawer-sub tabular">当前版本 v{version} · 最近保留 30 条快照</div>
        </div>
        <button
          type="button"
          className="fc-back-btn"
          style={{ width: 28, height: 28 }}
          aria-label="关闭版本抽屉"
          onClick={() => setHistoryDrawerOpen(false)}
        >
          <X size={14} />
        </button>
      </div>

      <div className="fc-drawer-toolbar">
        <input
          className="fc-drawer-search"
          placeholder="输入快照备注（如：定稿前备份）"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !busy) void handleSave()
          }}
        />
        <button
          type="button"
          className="fc-mini-pill is-on"
          style={{ height: 32, padding: '0 12px' }}
          disabled={busy}
          onClick={() => void handleSave()}
        >
          <Plus size={13} />
          <span>保存</span>
        </button>
      </div>

      <div className="fc-drawer-body">
        {versions.length === 0 ? (
          <div style={{ padding: '44px 12px', textAlign: 'center', color: 'var(--fc-ink-3)', fontSize: 13 }}>
            暂无历史快照。点击上方「保存」即可锁定当前画布状态，恢复时会自动先备份当前版本。
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {versions.map((v) => (
              <div
                key={v.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--fc-elevated)',
                  border: '1px solid var(--fc-bd-hair)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#ffffff' }}>{v.label}</div>
                  <div
                    className="tabular"
                    style={{ fontSize: 11, color: 'var(--fc-ink-3)', marginTop: 3, fontFamily: 'var(--fc-font-mono)' }}
                  >
                    v{v.versionNo} · {v.nodeCount} 节点 · {fmtTime(v.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  className="fc-mini-pill"
                  onClick={() =>
                    openConfirm({
                      title: '恢复历史快照',
                      message: `将画布恢复至「${v.label}」（v${v.versionNo}）？恢复前系统会自动为当前画布创建一份保护备份。`,
                      confirmLabel: '确认恢复',
                      onConfirm: async () => {
                        await restoreVersion(v.id)
                      },
                    })
                  }
                >
                  <RotateCcw size={11} />
                  <span>恢复</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}
