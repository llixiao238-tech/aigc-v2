import { createPortal } from 'react-dom'
import { AGENT_REF_MAP, type AgentRefGroupKey, type CustomLightingPrompt, type HomeUserRef } from './agentRefData'
import DirectorSpaceView, { type DirectorTabKey } from './DirectorSpaceView'

interface HomeAgentRefMenuProps {
  open: boolean
  activeGroup?: AgentRefGroupKey
  onGroupChange?: (group: AgentRefGroupKey) => void
  initialDetailPresetId: string | null
  selectedIds: string[]
  onTogglePreset: (id: string) => void
  onClearSelected?: () => void
  userRefUrls?: Set<string>
  onToggleDemoAsUserRef?: (ref: HomeUserRef) => void
  /** 当前底部输入框选中的模型模态，用于在静态生图模式下对动态运镜给出轻提示 */
  currentModality?: 'image' | 'video'
  customLightingPrompt?: CustomLightingPrompt | null
  onApplyCustomLighting?: (compiled: CustomLightingPrompt | null) => void
  onToast?: (msg: string) => void
  onClose: () => void
}

function mapGroupToInitialTab(
  group: AgentRefGroupKey | undefined,
  detailId: string | null,
): DirectorTabKey {
  if (detailId) {
    const preset = AGENT_REF_MAP.get(detailId)
    if (preset) {
      return preset.tier === 'mixed' ? 'mixed' : preset.dimensions[0]
    }
  }
  switch (group) {
    case 'tone':
      return 'color'
    case 'light':
      return 'lighting'
    case 'camera':
      return 'movement'
    case 'medium':
      return 'artStyle'
    case 'shutter':
      return 'mixed'
    case 'lens':
    default:
      return 'composition'
  }
}

export default function HomeAgentRefMenu({
  open,
  activeGroup,
  initialDetailPresetId,
  selectedIds,
  onTogglePreset,
  onClearSelected,
  userRefUrls,
  onToggleDemoAsUserRef,
  currentModality,
  customLightingPrompt,
  onApplyCustomLighting,
  onToast,
  onClose,
}: HomeAgentRefMenuProps) {
  if (!open) return null

  const initialTab = mapGroupToInitialTab(activeGroup, initialDetailPresetId)

  return createPortal(
    <div
      className="fh-portal-root fh-portal-pop"
      style={{ position: 'fixed', inset: 0, zIndex: 340 }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <DirectorSpaceView
        mode="overlay"
        initialTab={initialTab}
        initialDetailPresetId={initialDetailPresetId}
        selectedIds={selectedIds}
        onTogglePreset={onTogglePreset}
        onClearSelected={onClearSelected}
        userRefUrls={userRefUrls}
        onToggleDemoAsUserRef={onToggleDemoAsUserRef}
        currentModality={currentModality}
        customLightingPrompt={customLightingPrompt}
        onApplyCustomLighting={onApplyCustomLighting}
        onPrimaryAction={() => onClose()}
        primaryActionLabel="应用返回"
        onClose={onClose}
        onToast={onToast}
      />
    </div>,
    document.body,
  )
}
