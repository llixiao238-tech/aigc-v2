import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, History, Mic, MicOff, Send, SlidersHorizontal, X } from 'lucide-react'
import { api } from '../../../api/client'
import { useWorkflowStore } from '../workflowStore'
import { attachFlowAudioConsumer, type FlowAudioEngine } from './flowAudioEngine'
import { FlowDuplexCoordinator } from './flowDuplexCoordinator'
import { traceFlow } from './flowTraceClient'
import {
  FLOW_LLM_PRESETS,
  type FlowAutonomyMode,
  type FlowCanvasCallbacks,
} from './flowTypes'
import { useFlowVoiceStore } from './flowVoiceStore'
import './flow-voice.css'

interface Props {
  projectId: number | null
  callbacks: FlowCanvasCallbacks
}

/**
 * Flow 单入口接近全双工语音画布胶囊（v2）
 * - 还原 landing 页 voice-dock 极简黑曜石风格
 * - 自由麦 + 按住 V 说话双模式共用同一条 L0/L1 流式管线
 * - 集成 LiveKit 投机预推、Pipecat 语义 EOU、Freefall 逐工具 SSE 执行与 8s 活跃草稿锚点
 */
export default function FlowVoiceDock({ projectId, callbacks }: Props) {
  const {
    captureMode,
    autonomyMode,
    llmPresetId,
    asrEngine,
    asrConfigured,
    status,
    userLiveText,
    userStableText,
    userStashText,
    userFinalText,
    agentReply,
    voiceLevel,
    softCommitAlt,
    streamingSteps,
    queuedCount,
    pendingConfirm,
    lastMetrics,
    history,
    drawerOpen,
    debugOpen,
    videoMarkLog,
    setCaptureMode,
    setAutonomyMode,
    setLlmPresetId,
    setAsrEngine,
    setServerConfig,
    setStatus,
    setUserLiveText,
    setAgentReply,
    setShowIndexBadges,
    clearHighlights,
    clearSoftCommitAlt,
    toggleDrawer,
    toggleDebug,
  } = useFlowVoiceStore()

  const [textInput, setTextInput] = useState('')
  const engineRef = useRef<FlowAudioEngine | null>(null)
  const coordinatorRef = useRef<FlowDuplexCoordinator | null>(null)
  const cbRef = useRef(callbacks)
  cbRef.current = callbacks
  const projectIdRef = useRef(projectId)
  projectIdRef.current = projectId
  const pttHeldRef = useRef(false)

  // 拉取 Flow 后端配置（仅探测是否配好 Key，不回传密钥）+ 后台静默预热 LLM 前缀缓存与 ASR 热备长连接
  useEffect(() => {
    let alive = true
    api<{
      asrConfigured: boolean
      dashscopeConfigured: boolean
      tokengineConfigured: boolean
      defaultProvider?: string
      defaultModel?: string
    }>('/api/flow/config')
      .then((cfg) => {
        if (!alive || !cfg) return
        setServerConfig(cfg)
        const st = useFlowVoiceStore.getState()
        // 并行预热 ASR 长连接与 LLM 前缀缓存（不再串行等待 warmup！）
        if (cfg.asrConfigured && st.asrEngine !== 'browser' && engineRef.current) {
          void engineRef.current.prewarmWs().catch(() => {})
        }
        if (cfg.dashscopeConfigured) {
          void api('/api/flow/warmup', { method: 'POST' }).catch(() => {})
        }
      })
      .catch(() => {
        if (alive) setServerConfig({ asrConfigured: false, dashscopeConfigured: false, tokengineConfigured: false })
      })
    return () => {
      alive = false
    }
  }, [setServerConfig])

  // 初始化近全双工协调器 + 挂载全局常驻单例音频引擎（切出画布页仅软静音热备，绝不销毁重连）
  useEffect(() => {
    const coordinator = new FlowDuplexCoordinator(
      () => projectIdRef.current,
      () => cbRef.current,
    )
    coordinatorRef.current = coordinator

    const { engine, detach } = attachFlowAudioConsumer({
      onStatus: (s) => {
        const st = useFlowVoiceStore.getState()
        if (s === 'connecting') {
          if ((st.captureMode === 'handsfree' || pttHeldRef.current) && !engineRef.current?.isReady()) {
            st.setStatus('connecting')
            st.setAgentReply('正在连接语音引擎…')
          }
        } else if (s === 'ready' && st.status === 'connecting') {
          if (st.captureMode === 'handsfree') {
            st.setStatus('listening')
            st.setAgentReply('自由麦已开启，直接说指令即可')
          } else {
            st.setStatus('idle')
            st.setAgentReply('')
          }
        }
      },
      onSpeechStart: () => {
        coordinator.handleSpeechStart()
      },
      onInterim: (fullText, onsetPerfMs, stableText, stashText) => {
        coordinator.handleInterim(fullText, onsetPerfMs, stableText, stashText)
      },
      getCorpusText: () => cbRef.current.getAsrHotwords?.() || '',
      onFinal: (text, onsetPerfMs, releasePerfMs) => {
        coordinator.handleFinal(text, onsetPerfMs, releasePerfMs, 'voice')
      },
      onLevel: (lvl) => {
        useFlowVoiceStore.getState().setVoiceLevel(lvl)
      },
      onError: (msg) => {
        traceFlow('dock', 'engine_error', { message: msg }, true)
        const st = useFlowVoiceStore.getState()
        st.setAgentReply(msg)
        st.setStatus('error')
      },
    })
    engineRef.current = engine
    traceFlow('dock', 'mount', { projectId, captureMode: useFlowVoiceStore.getState().captureMode })

    // 如果配置早于消费者挂载已确认可用（例如从其他页面切回画布），静默兜底保活
    const cur = useFlowVoiceStore.getState()
    if (cur.asrConfigured && cur.asrEngine !== 'browser' && !engine.isReady()) {
      void engine.prewarmWs().catch(() => {})
    }

    return () => {
      traceFlow('dock', 'unmount', { projectId }, true)
      coordinator.dispose()
      coordinatorRef.current = null
      detach()
      engineRef.current = null
    }
  }, [])

  const useBrowserFallback = asrEngine === 'browser' || asrConfigured === false

  // 切换自由麦 / 按住说话（统一单 WS 零重连瞬切）
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.setMode(captureMode)
    if (captureMode === 'handsfree') {
      const warm = !useBrowserFallback && engine.isReady() && engine.isMicReady()
      if (warm) {
        const st = useFlowVoiceStore.getState()
        st.setStatus('listening')
        st.setAgentReply('自由麦已开启，直接说指令即可')
        st.setShowIndexBadges(true)
      }
      void engine
        .startHandsFree(useBrowserFallback)
        .then(() => {
          const st = useFlowVoiceStore.getState()
          if (st.captureMode !== 'handsfree') return
          st.setStatus('listening')
          st.setAgentReply('自由麦已开启，直接说指令即可')
          st.setShowIndexBadges(true)
        })
        .catch((err) => {
          const st = useFlowVoiceStore.getState()
          if (st.captureMode !== 'handsfree') return
          st.setAgentReply(err?.message || '麦克风启动失败')
          st.setStatus('error')
        })
    } else {
      engine.stopHandsFree()
      const st = useFlowVoiceStore.getState()
      st.setShowIndexBadges(false)
      if (st.status === 'listening' || st.status === 'connecting') {
        st.setStatus('idle')
      }
    }
  }, [captureMode, useBrowserFallback])

  const beginPtt = useCallback(() => {
    if (pttHeldRef.current || useFlowVoiceStore.getState().captureMode !== 'ptt') return
    pttHeldRef.current = true
    const st = useFlowVoiceStore.getState()
    coordinatorRef.current?.handleSpeechStart()
    st.setUserLiveText('正在聆听…')
    engineRef.current?.startPtt(st.asrEngine === 'browser' || st.asrConfigured === false).catch((err) => {
      pttHeldRef.current = false
      const cur = useFlowVoiceStore.getState()
      cur.setAgentReply(err?.message || '麦克风启动失败')
      cur.setStatus('error')
      cur.setShowIndexBadges(false)
    })
  }, [])

  const endPtt = useCallback(() => {
    if (!pttHeldRef.current) return
    pttHeldRef.current = false
    const st = useFlowVoiceStore.getState()
    const committed = engineRef.current?.commitPtt(st.asrEngine === 'browser' || st.asrConfigured === false) ?? false
    st.setShowIndexBadges(false)
    if (committed) {
      if (st.status === 'listening') st.setStatus('thinking')
    } else {
      st.setUserLiveText('')
      if (st.status === 'listening') {
        st.setStatus('idle')
        st.setAgentReply('按住说话，松手提交')
      }
    }
  }, [])

  // 窗口失焦 / 切到后台标签页时使用 Soft-Mute 软静音（停推音频零计费，绝不断开 WS 或关麦）
  useEffect(() => {
    let mutedByBlur = false
    let blurTimer: number | null = null

    const clearBlurTimer = () => {
      if (blurTimer != null) {
        window.clearTimeout(blurTimer)
        blurTimer = null
      }
    }

    const applySoftMute = () => {
      clearBlurTimer()
      const st = useFlowVoiceStore.getState()
      if (st.captureMode === 'handsfree') {
        mutedByBlur = true
        traceFlow('dock', 'soft_mute_blur', { hidden: document.hidden }, true)
        engineRef.current?.setSoftMuted(true)
        st.setShowIndexBadges(false)
        if (st.status === 'listening') st.setStatus('idle')
        st.setAgentReply('已切离窗口，自由麦已自动静音')
      }
      endPtt()
    }

    const scheduleSoftMute = () => {
      clearBlurTimer()
      blurTimer = window.setTimeout(() => {
        blurTimer = null
        if (!document.hasFocus() || document.hidden) {
          applySoftMute()
        }
      }, 150)
    }

    const resumeIfMuted = () => {
      clearBlurTimer()
      if (!mutedByBlur || document.hidden) return
      mutedByBlur = false
      const st = useFlowVoiceStore.getState()
      if (st.captureMode === 'handsfree' && engineRef.current) {
        traceFlow('dock', 'soft_mute_focus', {}, true)
        engineRef.current.setSoftMuted(false)
        st.setShowIndexBadges(true)
        st.setStatus('listening')
        st.setAgentReply('已回到画布，自由麦已恢复')
      }
    }

    const onVis = () => {
      if (document.hidden) applySoftMute()
      else resumeIfMuted()
    }

    window.addEventListener('blur', scheduleSoftMute)
    window.addEventListener('focus', resumeIfMuted)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearBlurTimer()
      window.removeEventListener('blur', scheduleSoftMute)
      window.removeEventListener('focus', resumeIfMuted)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [endPtt])

  // 全局按住 V 说话 + Enter 确认 + Esc 取消
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (useWorkflowStore.getState().topMode !== 'canvas') return
      const el = e.target as HTMLElement | null
      if (el && el.closest('input, textarea, select, [contenteditable]')) return
      if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (useFlowVoiceStore.getState().captureMode === 'ptt') {
          e.preventDefault()
          beginPtt()
        }
      } else if (e.key === 'Escape') {
        coordinatorRef.current?.abortAll()
        pttHeldRef.current = false
        const st = useFlowVoiceStore.getState()
        st.clearHighlights()
        st.setShowIndexBadges(false)
        st.setStatus('idle')
        st.setAgentReply('')
      } else if (e.key === 'Enter' && useFlowVoiceStore.getState().pendingConfirm) {
        e.preventDefault()
        const pc = useFlowVoiceStore.getState().pendingConfirm
        useFlowVoiceStore.getState().clearHighlights()
        pc?.onConfirm()
        useFlowVoiceStore.getState().setStatus('idle')
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyV') endPtt()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [beginPtt, endPtt])

  const submitText = (e: React.FormEvent) => {
    e.preventDefault()
    const v = textInput.trim()
    if (!v) return
    setTextInput('')
    coordinatorRef.current?.handleFinal(v, performance.now(), null, 'text')
  }

  const showRibbon = Boolean(userLiveText) || status === 'thinking' || streamingSteps.length > 0 || queuedCount > 0
  const isInterim = Boolean(userLiveText)
  const waveHeights = [0.45, 0.9, 0.65, 1.0].map((k) => Math.max(4, Math.round(4 + voiceLevel * 12 * k)))

  const subtitleText =
    agentReply ||
    (captureMode === 'ptt' ? '按住 V 键或左侧圆球说话，松手即达' : '自由麦聆听中，直接说出画布指令')

  const formatMetrics = () => {
    if (!lastMetrics) return ''
    const esc = lastMetrics.repaired ? '🛡 自动纠偏 · ' : lastMetrics.escalated ? '🧠 深度编排 · ' : ''
    const hops = lastMetrics.reactHops && lastMetrics.reactHops > 1 ? `${lastMetrics.reactHops}跳 · ` : ''
    const cachePct =
      lastMetrics.promptTokens && lastMetrics.cachedTokens
        ? `缓存${Math.round((lastMetrics.cachedTokens / lastMetrics.promptTokens) * 100)}% · `
        : ''
    if (lastMetrics.path === 'L1-stream' || lastMetrics.path === 'L1') {
      const asr = lastMetrics.asrTailMs != null ? `ASR ${lastMetrics.asrTailMs}ms · ` : ''
      const first = lastMetrics.firstToolMs != null ? `首工具 ${lastMetrics.firstToolMs}ms · ` : ''
      return `${esc}${hops}${cachePct}${asr}${first}LLM ${lastMetrics.llmTotalMs ?? '-'}ms (TTFT ${lastMetrics.ttftMs ?? '-'}) · 总 ${lastMetrics.totalMs}ms`
    }
    return `${lastMetrics.path} ${lastMetrics.totalMs}ms${lastMetrics.note ? ` · ${lastMetrics.note}` : ''}`
  }

  const metricsIsFast = lastMetrics && lastMetrics.path.startsWith('L0')

  return (
    <div className="flow-voice-dock" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
      {/* 可展开交互记录抽屉 */}
      {drawerOpen && (
        <div className="flow-history-drawer">
          <div className="flow-history-head">
            <span>Flow 语音与延迟记录（最近 {history.length} 条）</span>
            <button type="button" className="flow-capsule-icon-btn" onClick={toggleDrawer} aria-label="收起记录">
              <X size={13} />
            </button>
          </div>
          {videoMarkLog.length > 0 && (
            <div className="flow-history-item" style={{ border: '1px solid rgba(45,212,191,0.3)' }}>
              <div className="flow-history-item-meta">
                <span>最近打点回溯（“标记”）</span>
                <span>共 {videoMarkLog.length} 次</span>
              </div>
              <div>
                {videoMarkLog[0].onsetAt} · 开口回溯 {videoMarkLog[0].detectDeltaMs}ms（{videoMarkLog[0].label}）
              </div>
            </div>
          )}
          {history.length === 0 ? (
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', padding: '8px 2px' }}>
              暂无记录。试试自由麦说“帮我生成一个图像节点”，紧接着说“要做圣诞树，雪夜温暖灯光”。
            </div>
          ) : (
            history.map((h) => (
              <div key={h.id} className="flow-history-item">
                <div className="flow-history-item-meta">
                  <span>{h.time} · {h.tools.join(', ') || 'reply'}</span>
                  <span>
                    {h.metrics?.path} {h.metrics?.totalMs ?? 0}ms
                    {h.metrics?.firstToolMs != null ? ` (首工具 ${h.metrics.firstToolMs}ms)` : ''}
                    {h.metrics?.ttftMs != null && h.metrics?.firstToolMs == null ? ` (TTFT ${h.metrics.ttftMs}ms)` : ''}
                  </span>
                </div>
                <div>你：{h.userText}</div>
                <div style={{ color: '#5eead4' }}>flow：{h.reply}</div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 上方用户实时转写带（stable 实白 + stash 半透明 + 流式步骤胶囊） */}
      {showRibbon && (
        <div className={`flow-user-ribbon ${isInterim ? 'is-interim' : ''}`}>
          <span className="flow-wave" aria-hidden="true">
            {waveHeights.map((h, i) => (
              <span key={i} style={{ height: `${h}px` }} />
            ))}
          </span>
          {userLiveText ? (
            <span className="flow-user-text">
              {userStableText ? <span>{userStableText}</span> : null}
              {userStashText ? <span className="flow-user-stash">{userStashText}</span> : null}
              {!userStableText && !userStashText ? <span>{userLiveText}</span> : null}
            </span>
          ) : (
            <span>{userFinalText}</span>
          )}
          {queuedCount > 0 && <span className="flow-preempt-dot" title="无损 FIFO 排队中">排队 +{queuedCount}</span>}
          {streamingSteps.length > 0 && (
            <span className="flow-steps-inline">
              {streamingSteps.slice(-3).map((step, i) => (
                <span key={`${step}-${i}`} className="flow-step-chip">
                  {step}
                </span>
              ))}
            </span>
          )}
        </div>
      )}

      {/* 核心黑曜石 Flow 胶囊 */}
      <div className={`flow-capsule is-${status}`}>
        <button
          type="button"
          className={`flow-orb-btn ${status === 'listening' ? 'is-listening' : ''} ${status === 'thinking' ? 'is-thinking' : ''}`}
          title={captureMode === 'ptt' ? '按住说话（或长按 V 键）' : '点击切回按住说话模式'}
          onPointerDown={() => {
            if (captureMode === 'ptt') beginPtt()
          }}
          onPointerUp={() => {
            if (captureMode === 'ptt') endPtt()
          }}
          onPointerLeave={() => {
            if (captureMode === 'ptt') endPtt()
          }}
          onClick={() => {
            if (captureMode === 'handsfree') setCaptureMode('ptt')
          }}
          aria-label="Flow 语音入口"
        >
          <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="14" fill="#060606" />
            <rect x="12" y="10" width="3.1" height="7.8" rx="1.55" fill="#ffffff" transform="rotate(-13 13.5 13.9)" />
            <rect x="18.6" y="8.8" width="3.1" height="7.8" rx="1.55" fill="#ffffff" transform="rotate(-13 20.1 12.7)" />
          </svg>
        </button>

        <div className={`flow-subtitle ${agentReply ? '' : 'is-muted'}`} title={subtitleText}>
          {subtitleText}
        </div>

        {softCommitAlt && softCommitAlt.expiresAt > Date.now() && !pendingConfirm && (
          <button
            type="button"
            className="flow-pill-btn"
            style={{ borderColor: 'rgba(250,204,21,0.5)', color: '#fde047' }}
            onClick={() => {
              const alt = softCommitAlt
              clearSoftCommitAlt()
              const reply = alt.applyAlternative()
              setAgentReply(reply)
            }}
          >
            换另一个 ({softCommitAlt.altLabel})
          </button>
        )}

        {pendingConfirm && (
          <div className="flow-confirm-actions">
            <button
              type="button"
              className={`flow-pill-btn ${pendingConfirm.kind === 'delete' ? 'is-danger' : 'is-primary'}`}
              onClick={() => {
                const pc = pendingConfirm
                clearHighlights()
                pc.onConfirm()
                setStatus('idle')
              }}
            >
              {pendingConfirm.confirmLabel}
            </button>
            <button
              type="button"
              className="flow-pill-btn"
              onClick={() => {
                const pc = pendingConfirm
                clearHighlights()
                pc.onCancel?.()
                setStatus('idle')
                setAgentReply('已取消')
              }}
            >
              取消
            </button>
          </div>
        )}

        <button
          type="button"
          className={`flow-capsule-icon-btn ${captureMode === 'handsfree' ? 'is-active' : ''}`}
          title={captureMode === 'handsfree' ? '当前：自由麦（点击切按住 V 说话）' : '当前：按住 V 说话（点击切自由麦）'}
          onClick={() => setCaptureMode(captureMode === 'ptt' ? 'handsfree' : 'ptt')}
          aria-label="切换收音模式"
        >
          {captureMode === 'handsfree' ? <Mic size={14} /> : <MicOff size={14} />}
        </button>
        <button
          type="button"
          className={`flow-capsule-icon-btn ${drawerOpen ? 'is-active' : ''}`}
          title="查看语音与延迟记录"
          onClick={toggleDrawer}
          aria-label="语音记录"
        >
          <History size={14} />
        </button>
        <button
          type="button"
          className={`flow-capsule-icon-btn ${debugOpen ? 'is-active' : ''}`}
          title="展开/收起测速与文字测试栏"
          onClick={toggleDebug}
          aria-label="测速栏"
        >
          <SlidersHorizontal size={14} />
        </button>
      </div>

      {/* 测速与控制条 */}
      {debugOpen && (
        <div className="flow-debug-strip">
          <button
            type="button"
            className={`flow-pill-btn ${captureMode === 'ptt' ? 'is-active' : ''}`}
            onClick={() => setCaptureMode('ptt')}
          >
            按住 V
          </button>
          <button
            type="button"
            className={`flow-pill-btn ${captureMode === 'handsfree' ? 'is-active' : ''}`}
            onClick={() => setCaptureMode('handsfree')}
          >
            自由麦
          </button>

          <select
            className="flow-debug-select"
            value={autonomyMode}
            onChange={(e) => setAutonomyMode(e.target.value as FlowAutonomyMode)}
            title="协作自治度模式"
          >
            <option value="ok">OK 模式</option>
            <option value="sync">默契模式</option>
            <option value="director">导演模式</option>
          </select>

          <select
            className="flow-debug-select"
            value={llmPresetId}
            onChange={(e) => setLlmPresetId(e.target.value)}
            title="切换快轨模型对比延迟"
          >
            {FLOW_LLM_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.shortLabel}
              </option>
            ))}
          </select>

          <select
            className="flow-debug-select"
            value={useBrowserFallback ? 'browser' : 'qwen-realtime'}
            onChange={(e) => setAsrEngine(e.target.value as 'qwen-realtime' | 'browser')}
            title="语音识别引擎"
          >
            <option value="qwen-realtime" disabled={asrConfigured === false}>
              {asrConfigured === false ? 'Qwen-ASR (未配Key)' : 'Qwen-ASR'}
            </option>
            <option value="browser">浏览器原生</option>
          </select>

          <form onSubmit={submitText} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input
              className="flow-debug-input"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="文字直测：帮我生成一个图像节点"
            />
            <button type="submit" className="flow-capsule-icon-btn" title="发送测试指令" aria-label="发送">
              <Send size={13} />
            </button>
          </form>

          {lastMetrics && (
            <span
              className={`flow-metrics-pill ${metricsIsFast ? 'is-l0' : ''}`}
            >
              <Activity size={10} style={{ verticalAlign: '-1px', marginRight: 3 }} />
              {formatMetrics()}
            </span>
          )}
          <span
            style={{ fontSize: 11, color: '#4ade80', opacity: 0.85, whiteSpace: 'nowrap' }}
            title="所有语音、字幕延迟、VAD 与执行日志自动记录到 logs/flow-test-trace.jsonl"
          >
            ● 自动日志监控
          </span>
        </div>
      )}
    </div>
  )
}
