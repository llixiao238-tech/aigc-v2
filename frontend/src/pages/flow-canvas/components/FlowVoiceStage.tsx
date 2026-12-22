import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Mic, MicOff, Send, Square, Trash2, X } from 'lucide-react'
import { api } from '../../../api/client'
import { attachFlowAudioConsumer, type FlowAudioEngine } from '../../workspace/flow/flowAudioEngine'
import { buildAsrHotwordCorpus } from '../../workspace/flow/flowTurnDetector'
import { FLOW_LLM_PRESETS } from '../../workspace/flow/flowTypes'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import { FlowCanvasCoordinator } from '../flow-engine/flowCoordinator'
import { applyVisualSwatchPick } from '../flow-engine/flowL0'
import ClarifySwatchesOverlay from './ClarifySwatchesOverlay'

interface Props {
  projectId: number | null
}

/**
 * 底部阴阳高对比对话式语音与文字唯一舞台（100% 对齐落地页设计）：
 * - 右侧暗透磨砂用户实时字幕气泡（明亮视频上自动反色）
 * - 居中/左侧纯白雕塑感 Agent 声学圆球胶囊（点击展开交互记录 + 统一文字指令输入框）
 * - 默认隐藏开发者调试面板（debugOpen: false），支持 Ctrl+Shift+D 或顶栏菜单按需切换
 */
export default function FlowVoiceStage({ projectId }: Props) {
  const {
    captureMode,
    llmPresetId,
    asrEngine,
    wsStatus,
    debugOpen,
    transcriptOpen,
    status,
    userLiveText,
    userStableText,
    userStashText,
    agentReply,
    streamingSteps,
    queuedCount,
    errorText,
    lastMetrics,
    history,
    pendingConfirm,
    softCommitAlt,
    setConfig,
    setCaptureMode,
    setLlmPresetId,
    setWsStatus,
    setStatus,
    setMicLevel,
    setErrorText,
    toggleTranscriptOpen,
    setTranscriptOpen,
    setPendingConfirm,
    setDangerPreviewIds,
    setReadyRunIds,
    setSoftCommitAlt,
    clearHistory,
  } = useCanvasFlowStore()
  const { brightVideoUnderDock, showToast } = useCanvasUiStore()

  const [micActive, setMicActive] = useState(false)
  const [textInput, setTextInput] = useState('')
  const [pttDown, setPttDown] = useState(false)

  const projectIdRef = useRef<number | null>(projectId)
  projectIdRef.current = projectId
  const hoveredNodeIdRef = useRef<string | null>(null)
  const listEndRef = useRef<HTMLDivElement>(null)
  const audioRef = useRef<FlowAudioEngine | null>(null)

  // 同步悬停节点 ID
  useEffect(() => {
    return useCanvasFlowStore.subscribe((s) => {
      const trail = s.pointerTrail
      hoveredNodeIdRef.current = trail.length ? trail[trail.length - 1].nodeId : null
    })
  }, [])

  const coordRef = useRef<FlowCanvasCoordinator | null>(null)
  if (!coordRef.current) {
    coordRef.current = new FlowCanvasCoordinator(
      () => projectIdRef.current,
      () => hoveredNodeIdRef.current,
      (busy) => audioRef.current?.setRouterBusy(busy),
    )
  }

  // 拉取 /api/flow/config 并静默预热 KV Prefix Cache + ASR 热备槽
  useEffect(() => {
    if (!projectId) return
    let cancelled = false
    void api<any>('/api/flow/config')
      .then((cfg) => {
        if (cancelled || !cfg) return
        setConfig({
          engineId: cfg.engineId,
          asrConfigured: Boolean(cfg.asrConfigured),
          dashscopeConfigured: Boolean(cfg.dashscopeConfigured),
          tokengineConfigured: Boolean(cfg.tokengineConfigured),
        })
        if (cfg.dashscopeConfigured) {
          void api('/api/flow/warmup', { method: 'POST' }).catch(() => {})
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [projectId, setConfig])

  // 绑定音频引擎单例回调
  useEffect(() => {
    const coord = coordRef.current!
    const { engine, detach } = attachFlowAudioConsumer({
      onSpeechStart: () => coord.handleSpeechStart(),
      onInterim: (full, onset, stable, stash) => coord.handleInterim(full, onset, stable, stash),
      onFinal: (text, onset, release) => coord.handleFinal(text, onset, release, 'voice'),
      onLevel: (lvl) => setMicLevel(lvl),
      getCorpusText: () => {
        const nodeTitles = useCanvasGraphStore.getState().nodes.map((n) => n.title)
        const materialTitles = useCanvasVaultStore.getState().materials.map((m) => m.title)
        return buildAsrHotwordCorpus(nodeTitles, materialTitles)
      },
      onError: (msg) => {
        setErrorText(msg)
        setMicActive(false)
      },
      onStatus: (s) => setWsStatus(s),
    })
    audioRef.current = engine

    return () => {
      coord.abortAll()
      detach()
      audioRef.current = null
    }
  }, [setErrorText, setMicLevel, setWsStatus])

  // 交互记录自动滚底
  useEffect(() => {
    if (transcriptOpen) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [history.length, transcriptOpen])

  const toggleHandsFree = useCallback(async () => {
    const engine = audioRef.current
    if (!engine) return
    setErrorText(null)
    if (micActive) {
      engine.stopHandsFree()
      engine.setSoftMuted(true)
      setMicActive(false)
      setStatus('idle')
      return
    }
    try {
      setCaptureMode('handsfree')
      engine.setSoftMuted(false)
      await engine.startHandsFree()
      setMicActive(true)
      setStatus('listening')
    } catch (e: any) {
      setErrorText(e?.message || '无法启动麦克风')
      setMicActive(false)
    }
  }, [micActive, setCaptureMode, setErrorText, setStatus])

  const handlePttDown = useCallback(async () => {
    const engine = audioRef.current
    if (!engine) return
    setErrorText(null)
    setPttDown(true)
    setCaptureMode('ptt')
    try {
      engine.setSoftMuted(false)
      await engine.startPtt()
      setStatus('listening')
    } catch (e: any) {
      setErrorText(e?.message || '无法启动按键说话')
      setPttDown(false)
    }
  }, [setCaptureMode, setErrorText, setStatus])

  const handlePttUp = useCallback(() => {
    if (!pttDown) return
    setPttDown(false)
    audioRef.current?.commitPtt()
  }, [pttDown])

  const submitText = () => {
    const clean = textInput.trim()
    if (!clean) return
    setTextInput('')
    coordRef.current?.handleFinal(clean, performance.now(), performance.now(), 'text')
  }

  const displayAgentText =
    errorText ||
    agentReply ||
    (streamingSteps.length > 0 ? streamingSteps[streamingSteps.length - 1] : '') ||
    (status === 'thinking' ? '正在编排画布…' : status === 'listening' ? '聆听中…' : '')

  const hasUserText = Boolean(userLiveText)
  const isConversing = hasUserText || Boolean(displayAgentText)

  return (
    <>
      <ClarifySwatchesOverlay
        onPickSwatch={(sw) => {
          const msg = applyVisualSwatchPick(sw)
          showToast(msg)
        }}
      />

      <div className={`fc-voice-stage ${brightVideoUnderDock ? 'is-bright-bg' : ''}`}>
        {/* 1. 安全确认闸门（扣费运行 / 删除保护） */}
        {pendingConfirm && (
          <div className={`fc-confirm-banner ${pendingConfirm.kind === 'delete' ? 'is-danger' : ''}`}>
            <span>{pendingConfirm.message}</span>
            <button
              type="button"
              className="fc-confirm-cta"
              onClick={() => {
                const pc = pendingConfirm
                setPendingConfirm(null)
                setDangerPreviewIds([])
                setReadyRunIds([])
                setStatus('idle')
                pc.onConfirm()
              }}
            >
              <Check size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
              {pendingConfirm.confirmLabel}
            </button>
            <button
              type="button"
              className="fc-confirm-cancel"
              onClick={() => {
                pendingConfirm.onCancel?.()
                setPendingConfirm(null)
                setDangerPreviewIds([])
                setReadyRunIds([])
                setStatus('idle')
              }}
            >
              取消
            </button>
          </div>
        )}

        {/* 2. 10s Soft-Commit 备选切换条 */}
        {softCommitAlt && Date.now() <= softCommitAlt.expiresAt && !pendingConfirm && (
          <div className="fc-confirm-banner">
            <span>{softCommitAlt.summary}</span>
            <button
              type="button"
              className="fc-confirm-cta"
              onClick={() => {
                const msg = softCommitAlt.applyAlternative()
                setSoftCommitAlt(null)
                showToast(msg)
              }}
            >
              {softCommitAlt.altLabel}
            </button>
            <button
              type="button"
              className="fc-confirm-cancel"
              onClick={() => setSoftCommitAlt(null)}
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* 3. 可展开语音交互记录 + 统一文字指令抽屉 */}
        {transcriptOpen && (
          <div className="fc-transcript-drawer" role="region" aria-label="Flow 语音与文字交互记录">
            <div className="fc-transcript-head">
              <strong>flow 对话与指令记录</strong>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                {lastMetrics && (
                  <span className="fc-transcript-meta tabular">
                    {lastMetrics.path} · {lastMetrics.totalMs}ms
                    {lastMetrics.firstToolMs != null ? ` (首工具 ${lastMetrics.firstToolMs}ms)` : ''}
                  </span>
                )}
                <button
                  type="button"
                  className="fc-mini-pill"
                  onClick={clearHistory}
                  title="清空本次会话记录"
                >
                  <Trash2 size={11} />
                  <span>清空</span>
                </button>
                <button
                  type="button"
                  className="fc-mini-pill"
                  style={{ padding: '0 6px' }}
                  onClick={() => setTranscriptOpen(false)}
                >
                  <X size={12} />
                </button>
              </div>
            </div>

            <div className="fc-transcript-list">
              {history.length === 0 ? (
                <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--fc-ink-3)', fontSize: 13 }}>
                  可直接点击右侧麦克风开口说话，或在下方输入文字指令（如「给我点灵感」「新建两个生图节点」）。
                </div>
              ) : (
                history.map((item) => (
                  <div key={item.id} className="fc-transcript-item">
                    <div className="fc-transcript-u">{item.userText}</div>
                    {item.reply && <div className="fc-transcript-a">{item.reply}</div>}
                    <div className="fc-transcript-meta tabular">
                      {item.time}
                      {item.tools.length ? ` · ${item.tools.join(', ')}` : ''}
                      {item.metrics ? ` · ${item.metrics.totalMs}ms` : ''}
                    </div>
                  </div>
                ))
              )}
              <div ref={listEndRef} />
            </div>

            <form
              className="fc-text-composer"
              onSubmit={(e) => {
                e.preventDefault()
                submitText()
              }}
            >
              <input
                placeholder="输入指令操控画布（回车发送，与语音共用完整上下文）…"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
              />
              <button type="submit" className="fc-text-send" title="发送指令">
                <Send size={13} />
              </button>
            </form>
          </div>
        )}

        {/* 4. 隐藏式开发者调试条（默认关闭，仅 Ctrl+Shift+D 或顶栏更多菜单开启） */}
        {debugOpen && (
          <div className="fc-debug-bar">
            <span>DEBUG</span>
            <select
              className="fc-select-pill"
              style={{ height: 24, fontSize: 11 }}
              value={llmPresetId}
              onChange={(e) => setLlmPresetId(e.target.value)}
            >
              {FLOW_LLM_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.shortLabel}
                </option>
              ))}
            </select>
            <span>ASR:{asrEngine}</span>
            <span>WS:{wsStatus}</span>
            <span>队列:{queuedCount}</span>
            {lastMetrics && (
              <span className="tabular">
                total:{lastMetrics.totalMs}ms
                {lastMetrics.firstToolMs != null ? ` / tool1:${lastMetrics.firstToolMs}ms` : ''}
                {lastMetrics.cachedTokens != null ? ` / kvCache:${lastMetrics.cachedTokens}/${lastMetrics.promptTokens}` : ''}
              </span>
            )}
          </div>
        )}

        {/* 5. 阴阳对话主舞台（用户右暗透气泡 × Agent 左/中纯白声学胶囊） */}
        <div className={`fc-voice-stack ${isConversing ? 'is-conversing' : ''}`}>
          {hasUserText && (
            <div className="fc-voice-row is-user">
              <div className="fc-user-ribbon">
                <span className={`fc-wave ${status !== 'listening' ? 'is-settled' : ''}`} aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                <span>
                  <span className="fc-speech-stable">{userStableText}</span>
                  {userStashText && <span className="fc-speech-stash">{userStashText}</span>}
                </span>
              </div>
            </div>
          )}

          <div className="fc-voice-row is-agent">
            <div className="fc-agent-bar">
              {/* 纯白雕塑感 Agent 胶囊（点击展开/收起交互记录与文字输入框） */}
              <button
                type="button"
                className={`fc-agent-capsule ${displayAgentText ? 'has-text' : ''}`}
                data-state={status}
                aria-expanded={transcriptOpen}
                title="点击展开/收起语音记录与文字指令框"
                onClick={toggleTranscriptOpen}
              >
                <div className="fc-mascot-ring">
                  <svg width="40" height="40" viewBox="0 0 32 32" aria-hidden="true">
                    <circle cx="16" cy="16" r="14.5" fill="#060606" />
                    <rect x="12.2" y="10" width="3" height="7.6" rx="1.5" fill="#ffffff" transform="rotate(-14 13.7 13.8)" />
                    <rect x="18.6" y="8.8" width="3" height="7.6" rx="1.5" fill="#ffffff" transform="rotate(-14 20.1 12.6)" />
                  </svg>
                </div>
                {displayAgentText && <span className="fc-agent-text">{displayAgentText}</span>}
              </button>

              {/* 自由麦一键开关 */}
              <button
                type="button"
                className={`fc-mic-pill ${micActive ? 'is-live' : ''}`}
                onClick={() => void toggleHandsFree()}
                title={micActive ? '点击关闭自由麦聆听' : '点击开启自由麦持续聆听（忙 320ms / 闲 380ms 收口）'}
              >
                {micActive ? <Mic size={15} /> : <MicOff size={15} />}
                <span>{micActive ? '自由麦聆听中' : '开口说'}</span>
              </button>

              {/* 按住说话（PTT）快捷胶囊 */}
              {!micActive && (
                <button
                  type="button"
                  className={`fc-mic-pill ${pttDown ? 'is-live' : ''}`}
                  onMouseDown={() => void handlePttDown()}
                  onMouseUp={handlePttUp}
                  onMouseLeave={handlePttUp}
                  title="按住说话，松开即刻执行"
                >
                  <span>{pttDown ? '松开发送' : '按住说'}</span>
                </button>
              )}

              {/* 在途执行停止按钮 */}
              {(status === 'thinking' || queuedCount > 0) && (
                <button
                  type="button"
                  className="fc-mic-pill"
                  onClick={() => coordRef.current?.abortAll()}
                  title="立即停止当前任务 (Esc)"
                >
                  <Square size={12} />
                  <span>停止{queuedCount > 0 ? ` (${queuedCount})` : ''}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
