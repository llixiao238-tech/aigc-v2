import { useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { AGENT_REF_MAP, type CustomLightingPrompt } from './agentRefData'
import DirectorSpaceView from './DirectorSpaceView'

export const DIRECTOR_HANDOFF_KEY = 'flow_director_space_handoff_v1'

export default function DirectorSpacePage() {
  const navigate = useNavigate()
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [customLighting, setCustomLighting] = useState<CustomLightingPrompt | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)

  const showToast = useCallback((msg: string) => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    setToast(msg)
    timerRef.current = window.setTimeout(() => {
      setToast(null)
      timerRef.current = null
    }, 2600)
  }, [])

  const handleTogglePreset = useCallback(
    (id: string) => {
      const preset = AGENT_REF_MAP.get(id)
      if (!preset) return
      setSelectedIds((prev) => {
        if (prev.includes(id)) {
          return prev.filter((x) => x !== id)
        }
        if (preset.mutexGroup) {
          const conflicting = prev.find((x) => AGENT_REF_MAP.get(x)?.mutexGroup === preset.mutexGroup)
          if (conflicting) {
            const oldLabel = AGENT_REF_MAP.get(conflicting)?.label.split(' ')[0] ?? ''
            showToast(`已将同槽「${oldLabel}」切换为「${preset.label.split(' ')[0]}」`)
            return [...prev.filter((x) => x !== conflicting), id]
          }
        }
        return [...prev, id]
      })
    },
    [showToast],
  )

  const handleBringToHome = useCallback(
    (fusedPrompt: string) => {
      try {
        sessionStorage.setItem(
          DIRECTOR_HANDOFF_KEY,
          JSON.stringify({
            agentRefIds: selectedIds,
            customLightingPrompt: customLighting,
            fusedPrompt,
            createdAt: Date.now(),
          }),
        )
      } catch {
        // ignore storage quota errors
      }
      navigate('/')
    },
    [selectedIds, customLighting, navigate],
  )

  return (
    <>
      <DirectorSpaceView
        mode="page"
        selectedIds={selectedIds}
        onTogglePreset={handleTogglePreset}
        onClearSelected={() => setSelectedIds([])}
        customLightingPrompt={customLighting}
        onApplyCustomLighting={setCustomLighting}
        onPrimaryAction={handleBringToHome}
        primaryActionLabel="带入首页创作"
        onClose={() => navigate('/')}
        onToast={showToast}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            top: 70,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 500,
            padding: '8px 14px',
            borderRadius: 999,
            background: 'rgba(18, 18, 22, 0.94)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            color: '#fff',
            fontSize: 12,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          }}
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="关闭"
            style={{
              border: 'none',
              background: 'transparent',
              color: 'rgba(255,255,255,0.6)',
              cursor: 'pointer',
              display: 'inline-flex',
              padding: 0,
            }}
          >
            <X size={12} />
          </button>
        </div>
      )}
    </>
  )
}
