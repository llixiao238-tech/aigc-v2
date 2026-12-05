/* ============================ 画布工具栏 / 缩放控件 / 右键菜单 ============================ */
/* Phase 4 顶栏（N54/§3.10）：当前画布名（只读，切换走左侧画布栏）+ 保存状态点（N24）+
   成片按钮（N50）+ 关系线四档开关（N33）+ 一键整理（N68，仅选区）。
   画布切换/新建/重命名/删除全部移至左侧竖排画布栏（CanvasRail）。 */

import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import {
  Undo2, Redo2, Image as ImageIcon, Type as TypeIcon, Video as VideoIcon, Music2,
  Compass, Maximize, Trash2, Crosshair, Layers, Grid3x3, CircleDot, Square,
  Info, Boxes, PanelRight, Upload, Download, LayoutGrid, Film, GitBranch, Loader2, History,
} from 'lucide-react'

import { CANVAS_THEME } from './canvasTheme'
import type { CanvasBackgroundMode, CanvasNodeType, ConnectionDisplayMode, ContextMenuState } from './canvasTypes'

/* ============================ 通用样式 ============================ */

const dockStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 2,
  height: 44,
  padding: '0 8px',
  borderRadius: 12,
  border: `1px solid ${CANVAS_THEME.toolbar.border}`,
  background: CANVAS_THEME.toolbar.panel,
  backdropFilter: 'blur(10px)',
  boxShadow: '0 8px 28px rgba(0,0,0,.30)',
}

const iconBtn = (active?: boolean): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 32,
  height: 32,
  border: 'none',
  borderRadius: 8,
  background: active ? CANVAS_THEME.toolbar.activeBg : 'transparent',
  color: active ? CANVAS_THEME.toolbar.activeText : CANVAS_THEME.toolbar.item,
  cursor: 'pointer',
})
const iconBtnHover = (event: React.MouseEvent<HTMLButtonElement>, active?: boolean) => {
  event.currentTarget.style.background = active ? CANVAS_THEME.toolbar.activeBg : CANVAS_THEME.toolbar.itemHover
}
const iconBtnLeave = (event: React.MouseEvent<HTMLButtonElement>, active?: boolean) => {
  event.currentTarget.style.background = active ? CANVAS_THEME.toolbar.activeBg : 'transparent'
}

const divider = (): CSSProperties => ({ width: 1, height: 22, background: CANVAS_THEME.toolbar.border, margin: '0 4px', flexShrink: 0 })

/* ============================ 顶部工具栏 ============================ */

/** 关系线四档（N33） */
const CONNECTION_MODES: { value: ConnectionDisplayMode; label: string; hint: string }[] = [
  { value: 'none', label: '隐藏全部', hint: '不画任何参考线（引用仍保留）' },
  { value: 'innermost', label: '仅最内层组内', hint: '只画同组内的参考线（默认）' },
  { value: 'all-groups', label: '全部组内', hint: '画所有同组（含嵌套）的参考线' },
  { value: 'all', label: '全部含跨组', hint: '跨组引用也画线' },
]

type SaveStatus = 'saved' | 'dirty' | 'failed'

type CanvasToolbarProps = {
  nodeCount: number
  canvasTitle: string
  /** 保存状态点（N24：已保存/有改动/失败重试） */
  saveStatus: SaveStatus
  onRetrySave: () => void
  /** 成片（N50） */
  composing: boolean
  canCompose: boolean
  onCompose: () => void
  /** 成片输出清晰度（与项目画幅共同决定成片分辨率，默认 1080P） */
  composeResolution?: '720P' | '1080P'
  onComposeResolutionChange?: (value: '720P' | '1080P') => void
  /** 关系线四档（N33） */
  connectionMode: ConnectionDisplayMode
  onConnectionModeChange: (mode: ConnectionDisplayMode) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onAddNode: (type: CanvasNodeType) => void
  backgroundMode: CanvasBackgroundMode
  onBackgroundModeChange: (mode: CanvasBackgroundMode) => void
  showImageInfo: boolean
  onToggleImageInfo: () => void
  onClear: () => void
  /** 图层面板开关 */
  isLayersOpen: boolean
  onToggleLayers: () => void
  /** 导出画布 JSON */
  onExportJson: () => void
  /** 导入画布 JSON */
  onImportJson: () => void
  /** 一键整理（N68：仅对选中范围生效；未选中时提示） */
  onTidyUp: () => void
  hasSelection: boolean
  /** 历史版本面板（CV-01） */
  onOpenHistory: () => void
}

export function CanvasToolbar(props: CanvasToolbarProps) {
  const { onAddNode } = props
  const [modeMenuOpen, setModeMenuOpen] = useState(false)
  const modeMenuRef = useRef<HTMLDivElement>(null)

  /* 点击外部关闭关系线档位菜单 */
  useEffect(() => {
    if (!modeMenuOpen) return
    const handleDown = (event: MouseEvent) => {
      if (modeMenuRef.current && !modeMenuRef.current.contains(event.target as Node)) setModeMenuOpen(false)
    }
    window.addEventListener('mousedown', handleDown)
    return () => window.removeEventListener('mousedown', handleDown)
  }, [modeMenuOpen])

  const modeIndex = CONNECTION_MODES.findIndex((m) => m.value === props.connectionMode)
  const activeMode = CONNECTION_MODES[modeIndex >= 0 ? modeIndex : 1]

  const saveDot =
    props.saveStatus === 'saved' ? '#34d399' : props.saveStatus === 'dirty' ? '#fbbf24' : '#f87171'
  const saveText = props.saveStatus === 'saved' ? '已保存' : props.saveStatus === 'dirty' ? '有改动' : '保存失败，点击重试'

  return (
    <div style={{ position: 'absolute', top: 12, left: 12, zIndex: 60, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }} data-canvas-no-zoom>
      {/* 画布名（只读）+ 保存状态 + 成片 */}
      <div style={dockStyle}>
        <Layers size={15} style={{ margin: '0 2px', opacity: 0.7 }} />
        <span style={{ fontSize: 12.5, fontWeight: 600, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: CANVAS_THEME.node.text }}>
          {props.canvasTitle}
        </span>
        <button
          type="button"
          title={saveText}
          onClick={() => {
            if (props.saveStatus === 'failed') props.onRetrySave()
          }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, border: 'none', background: 'transparent', cursor: props.saveStatus === 'failed' ? 'pointer' : 'default', padding: '0 6px' }}
        >
          <span style={{ width: 8, height: 8, borderRadius: 999, background: saveDot, display: 'inline-block' }} />
          <span style={{ fontSize: 11, color: CANVAS_THEME.node.faint }}>{saveText}</span>
        </button>
        <div style={divider()} />
        {/* 成片清晰度（画幅取项目画面比例，竖屏 9:16 输出 1080×1920） */}
        <select
          title="成片输出清晰度（画幅沿用项目画面比例）"
          value={props.composeResolution || '1080P'}
          disabled={props.composing}
          onChange={(e) => props.onComposeResolutionChange?.(e.target.value as '720P' | '1080P')}
          style={{
            height: 28,
            padding: '0 6px',
            borderRadius: 8,
            border: `1px solid ${CANVAS_THEME.toolbar.border}`,
            background: 'transparent',
            color: CANVAS_THEME.node.muted,
            fontSize: 11.5,
            cursor: props.composing ? 'default' : 'pointer',
          }}
        >
          <option value="1080P">1080P</option>
          <option value="720P">720P</option>
        </select>
        <button
          type="button"
          title="拼接本画布成片：按分镜顺序合并全部定稿视频（画布右下角生成成片段）"
          disabled={!props.canCompose || props.composing}
          onClick={props.onCompose}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 32,
            padding: '0 14px',
            border: 'none',
            borderRadius: 8,
            background: props.composing ? CANVAS_THEME.toolbar.itemHover : 'rgba(56,189,248,0.18)',
            color: props.composing ? CANVAS_THEME.node.muted : '#7dd3fc',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: !props.canCompose || props.composing ? 'default' : 'pointer',
            opacity: !props.canCompose ? 0.5 : 1,
          }}
        >
          {props.composing ? <Loader2 size={14} style={{ animation: 'canvas-spin 0.8s linear infinite' }} /> : <Film size={14} />}
          {props.composing ? '拼接中…' : '成片'}
        </button>
      </div>

      <div style={dockStyle}>
        <ToolbarButton title="新建文本节点" onClick={() => onAddNode('text')}><TypeIcon size={16} /></ToolbarButton>
        <ToolbarButton title="导入本地图片" onClick={() => onAddNode('image')}><ImageIcon size={16} /></ToolbarButton>
        <ToolbarButton title="导入本地视频" onClick={() => onAddNode('video')}><VideoIcon size={16} /></ToolbarButton>
        <ToolbarButton title="导入本地音频" onClick={() => onAddNode('audio')}><Music2 size={16} /></ToolbarButton>
        <ToolbarButton title="新建分组框（拖入节点即成组）" onClick={() => onAddNode('group')}><Boxes size={16} /></ToolbarButton>
        <div style={divider()} />
        <ToolbarButton title="撤销 (Ctrl+Z)" disabled={!props.canUndo} onClick={props.onUndo}><Undo2 size={16} /></ToolbarButton>
        <ToolbarButton title="重做 (Ctrl+Shift+Z)" disabled={!props.canRedo} onClick={props.onRedo}><Redo2 size={16} /></ToolbarButton>
        <div style={divider()} />
        {/* 关系线四档（N33） */}
        <div ref={modeMenuRef} style={{ position: 'relative' }}>
          <ToolbarButton
            title={`关系线：${activeMode.label}（${activeMode.hint}）`}
            active={props.connectionMode !== 'innermost'}
            onClick={() => setModeMenuOpen((v) => !v)}
          >
            <GitBranch size={16} />
          </ToolbarButton>
          {modeMenuOpen && (
            <div
              style={{
                position: 'absolute',
                top: 40,
                left: 0,
                minWidth: 210,
                padding: 6,
                borderRadius: 12,
                border: `1px solid ${CANVAS_THEME.toolbar.border}`,
                background: CANVAS_THEME.toolbar.panel,
                backdropFilter: 'blur(12px)',
                boxShadow: '0 16px 48px rgba(0,0,0,.45)',
              }}
            >
              <div style={{ padding: '4px 10px 6px', fontSize: 11, color: CANVAS_THEME.node.faint }}>关系线显示范围</div>
              {CONNECTION_MODES.map((mode, i) => (
                <button
                  key={mode.value}
                  type="button"
                  title={mode.hint}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    width: '100%',
                    padding: '8px 10px',
                    border: 'none',
                    borderRadius: 8,
                    background: mode.value === props.connectionMode ? CANVAS_THEME.toolbar.activeBg : 'transparent',
                    color: mode.value === props.connectionMode ? CANVAS_THEME.toolbar.activeText : CANVAS_THEME.node.text,
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontSize: 12.5,
                  }}
                  onClick={() => {
                    props.onConnectionModeChange(mode.value)
                    setModeMenuOpen(false)
                  }}
                >
                  <span style={{ width: 14, fontSize: 11, color: CANVAS_THEME.node.faint, flexShrink: 0 }}>{['①', '②', '③', '④'][i]}</span>
                  {mode.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {/* 背景模式循环切换 */}
        <ToolbarButton
          title="切换背景（点阵/线格/无）"
          onClick={() => {
            const order: CanvasBackgroundMode[] = ['dots', 'lines', 'blank']
            props.onBackgroundModeChange(order[(order.indexOf(props.backgroundMode) + 1) % order.length])
          }}
        >
          {props.backgroundMode === 'dots' ? <CircleDot size={16} /> : props.backgroundMode === 'lines' ? <Grid3x3 size={16} /> : <Square size={16} />}
        </ToolbarButton>
        <ToolbarButton title="图片信息" active={props.showImageInfo} onClick={props.onToggleImageInfo}><Info size={16} /></ToolbarButton>
        <div style={divider()} />
        {/* 一键整理（N68：仅选区） */}
        <ToolbarButton
          title={props.hasSelection ? '一键整理选中节点（只影响选区，可撤销）' : '先框选要整理的节点'}
          disabled={!props.hasSelection}
          onClick={props.onTidyUp}
        >
          <LayoutGrid size={16} />
        </ToolbarButton>
        <ToolbarButton title="图层面板" active={props.isLayersOpen} onClick={props.onToggleLayers}><PanelRight size={16} /></ToolbarButton>
        {/* 历史版本（CV-01） */}
        <ToolbarButton title="历史版本：查看自动快照并回滚" onClick={props.onOpenHistory}><History size={16} /></ToolbarButton>
        <div style={divider()} />
        <ToolbarButton title="导入画布 JSON" onClick={props.onImportJson}><Upload size={16} /></ToolbarButton>
        <ToolbarButton title="导出画布 JSON" onClick={props.onExportJson}><Download size={16} /></ToolbarButton>
        <div style={divider()} />
        <ToolbarButton title="清空画布" onClick={props.onClear}><Trash2 size={16} /></ToolbarButton>
      </div>
    </div>
  )
}

function ToolbarButton({ title, onClick, disabled, active, children }: { title: string; onClick: () => void; disabled?: boolean; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      style={{ ...iconBtn(active), opacity: disabled ? 0.35 : 1, cursor: disabled ? 'default' : 'pointer' }}
      onMouseEnter={(e) => !disabled && iconBtnHover(e, active)}
      onMouseLeave={(e) => iconBtnLeave(e, active)}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/* ============================ 底部缩放控件 ============================ */

export function CanvasZoomControls({
  scale,
  onScaleChange,
  onReset,
  onFit,
  isMiniMapOpen,
  onToggleMiniMap,
}: {
  scale: number
  onScaleChange: (scale: number) => void
  onReset: () => void
  onFit: () => void
  isMiniMapOpen: boolean
  onToggleMiniMap: () => void
}) {
  return (
    <div style={{ position: 'absolute', bottom: 16, left: 16, zIndex: 60 }} data-canvas-no-zoom>
      <div style={dockStyle}>
        <ToolbarButton title={isMiniMapOpen ? '关闭小地图' : '打开小地图'} active={isMiniMapOpen} onClick={onToggleMiniMap}><Compass size={16} /></ToolbarButton>
        <ToolbarButton title="回到原点" onClick={onReset}><Crosshair size={16} /></ToolbarButton>
        <ToolbarButton title="适配全部内容" onClick={onFit}><Maximize size={16} /></ToolbarButton>
        <div style={divider()} />
        <input
          type="range"
          min="5"
          max="500"
          step="1"
          value={Math.round(scale * 100)}
          style={{ width: 96, accentColor: CANVAS_THEME.node.activeStroke, cursor: 'pointer' }}
          onChange={(event) => onScaleChange(Number(event.target.value) / 100)}
        />
        <span style={{ width: 40, textAlign: 'right', fontSize: 12, fontVariantNumeric: 'tabular-nums', color: CANVAS_THEME.node.muted }}>{Math.round(scale * 100)}%</span>
      </div>
    </div>
  )
}

/* ============================ 右键菜单 ============================ */

export type CanvasContextMenuAction = { key: string; label: string; icon?: ReactNode; danger?: boolean; divider?: boolean; disabled?: boolean; onClick?: () => void }

export function CanvasContextMenu({ menu, actions, onClose }: { menu: ContextMenuState; actions: CanvasContextMenuAction[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    window.addEventListener('mousedown', handleDown)
    return () => window.removeEventListener('mousedown', handleDown)
  }, [onClose])

  /* 靠近视口右/下边缘时翻转弹出方向，避免被裁剪 */
  const style: CSSProperties = { position: 'fixed', left: menu.x, top: menu.y }
  if (typeof window !== 'undefined') {
    if (menu.x + 220 > window.innerWidth) style.left = Math.max(8, menu.x - 220)
    if (menu.y + Math.min(actions.length * 38 + 16, 400) > window.innerHeight) style.top = Math.max(8, menu.y - Math.min(actions.length * 38 + 16, 400))
  }

  return (
    <div
      ref={ref}
      data-canvas-no-zoom
      style={{
        ...style,
        zIndex: 200,
        minWidth: 190,
        maxHeight: '60vh',
        overflowY: 'auto',
        padding: 6,
        borderRadius: 12,
        border: `1px solid ${CANVAS_THEME.toolbar.border}`,
        background: CANVAS_THEME.toolbar.panel,
        backdropFilter: 'blur(12px)',
        boxShadow: '0 16px 48px rgba(0,0,0,.5)',
      }}
    >
      {actions.map((action) =>
        action.divider ? (
          <div key={action.key} style={{ height: 1, background: CANVAS_THEME.toolbar.border, margin: '5px 6px' }} />
        ) : (
          <button
            key={action.key}
            type="button"
            disabled={action.disabled}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              width: '100%',
              padding: '8px 12px',
              border: 'none',
              borderRadius: 8,
              background: 'transparent',
              color: action.disabled ? CANVAS_THEME.node.faint : action.danger ? '#f87171' : CANVAS_THEME.node.text,
              fontSize: 12.5,
              cursor: action.disabled ? 'default' : 'pointer',
              textAlign: 'left',
            }}
            onMouseEnter={(e) => { if (!action.disabled) e.currentTarget.style.background = CANVAS_THEME.toolbar.itemHover }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
            onClick={() => {
              if (action.disabled) return
              action.onClick?.()
              onClose()
            }}
          >
            {action.icon}
            <span>{action.label}</span>
          </button>
        ),
      )}
    </div>
  )
}
