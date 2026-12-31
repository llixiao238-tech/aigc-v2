import type { FlowCaptureMode, FlowLocalPauseEvent } from './flowTypes'
import { traceFlow } from './flowTraceClient'

export interface FlowAudioCallbacks {
  onInterim: (fullText: string, onsetPerfMs: number, stableText?: string, stashText?: string) => void
  onFinal: (text: string, onsetPerfMs: number, releasePerfMs: number | null) => void
  onLevel: (level: number) => void
  onSpeechStart?: (onsetPerfMs: number) => void
  onLocalPause?: (ev: FlowLocalPauseEvent) => void
  getCorpusText?: () => string
  onError: (msg: string) => void
  onStatus?: (s: 'connecting' | 'ready' | 'closed') => void
}

const NOOP_CALLBACKS: FlowAudioCallbacks = {
  onInterim: () => {},
  onFinal: () => {},
  onLevel: () => {},
  onError: () => {},
}

const PCM_WORKLET_CODE = `
class Pcm16ResamplerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.srcRate = sampleRate;
    this.ratio = this.srcRate / this.targetRate;
    this.buffer = [];
    this.frac = 0;
    this.chunkSamples = 800; // 50ms @ 16kHz
    this.chunkSumSq = 0;
    this.chunkSamplesIn = 0;
    this.chunkPeak = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || !input[0].length) return true;
    const ch = input[0];
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i];
      const av = v < 0 ? -v : v;
      this.chunkSumSq += v * v;
      this.chunkSamplesIn += 1;
      if (av > this.chunkPeak) this.chunkPeak = av;
    }

    let idx = this.frac;
    while (idx < ch.length - 1) {
      const i0 = Math.floor(idx);
      const t = idx - i0;
      const sample = ch[i0] * (1 - t) + ch[i0 + 1] * t;
      const s = Math.max(-1, Math.min(1, sample));
      this.buffer.push(s < 0 ? s * 0x8000 : s * 0x7fff);
      idx += this.ratio;
    }
    this.frac = idx - ch.length;

    while (this.buffer.length >= this.chunkSamples) {
      const out = new Int16Array(this.buffer.splice(0, this.chunkSamples));
      const rms = this.chunkSamplesIn > 0 ? Math.sqrt(this.chunkSumSq / this.chunkSamplesIn) : 0;
      const peak = this.chunkPeak;
      this.chunkSumSq = 0;
      this.chunkSamplesIn = 0;
      this.chunkPeak = 0;
      this.port.postMessage({ pcm: out.buffer, rms, peak }, [out.buffer]);
    }
    return true;
  }
}
registerProcessor('pcm16-resampler', Pcm16ResamplerProcessor);
`

function int16BufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step))
  }
  return btoa(binary)
}

interface SpeechRecLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((ev: any) => void) | null
  onerror: ((ev: any) => void) | null
  onend: (() => void) | null
}

const HANDSHAKE_TIMEOUT_MS = 10_000
const HANDSHAKE_RETRY_DELAY_MS = 400
const HEARTBEAT_INTERVAL_MS = 20_000
const PONG_TIMEOUT_MS = 6_000
const HF_PAUSE_COMMIT_IDLE_MS = 380
// 忙时本来就进入队列，放宽收口阈值减少自然换气被切碎成多段碎片
const HF_PAUSE_COMMIT_BUSY_MS = 520
const HF_MAX_UTTERANCE_MS = 45_000
const PENDING_AUDIO_CAP = 80 // 4s @ 50ms chunks
const PRE_ROLL_CAP = 6 // 300ms @ 50ms chunks
const LEVEL_THROTTLE_MS = 50
const INTERIM_GAP_WARN_MS = 1500
const RECONNECT_DELAYS_MS = [500, 1500, 3000, 5000, 5000]

/**
 * 接近全双工双模式音频引擎 v4.6（零重连 · 防超时 · 全局单例热备）
 * - Single-Flight connectPromise + 每连接独立 wsEpoch/sessionUpdateSent 闭包，彻底消灭并发握手死锁超时
 * - 双模式（PTT 按住说话 & Hands-Free 自由麦）统一使用 turn_detection: null 手动 commit，切换 0ms 零重连
 * - 300ms Pre-Roll 环形缓冲 + 自适应噪声底噪双阈值滞后门控 + 220ms 投机预推 + 500ms 精准收口
 * - Soft-Mute 软静音（失焦/切页仅停推音频零计费，不断 WS、不关麦）；支持空闲超时自动释放麦克风硬件
 * - 20s 轻量 proxy.ping/pong 心跳保活，自动检测假死并后台静默自愈
 */
export class FlowAudioEngine {
  private callbacks: FlowAudioCallbacks
  private mode: FlowCaptureMode = 'ptt'

  private ws: WebSocket | null = null
  private wsReady = false
  private wsEpoch = 0
  private connectPromise: Promise<void> | null = null
  private manualClose = false
  private hasActiveConsumer = false
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempts = 0

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null
  private lastPongAt = 0

  private audioCtx: AudioContext | null = null
  private stream: MediaStream | null = null
  private workletNode: AudioWorkletNode | null = null
  private workletUrl: string | null = null
  private micPromise: Promise<void> | null = null
  private micEpoch = 0
  private lastSentCorpus = ''

  private softMuted = false
  private routerBusy = false
  private activePtt = false
  private pttWanted = false
  private pttChunksSent = 0
  private pttCommitOnReady = false
  private pendingAudioQueue: ArrayBuffer[] = []

  private handsfreeRunning = false
  private hfChunksSent = 0
  private hfSpeechChunks = 0
  /** FIFO per-commit metadata queue: guarantees concurrent speech never corrupts an earlier turn's onset/release timing */
  private pendingCommits: Array<{ onsetPerfMs: number; releasePerfMs: number | null; discard: boolean }> = []

  private onsetPerfMs = 0
  private releasePerfMs: number | null = null
  private lastVoiceMs = 0
  private silenceStartMs = 0
  private speakingNow = false
  private noiseFloor = 0.004
  private preRollRing: ArrayBuffer[] = []
  private lastLevelEmitMs = 0
  private lastLevelEmitVal = -1

  private utterancePeakRms = 0
  private utteranceRmsSum = 0
  private utteranceRmsCount = 0
  private turnInterimCount = 0
  private turnFirstInterimAtMs = 0
  private turnLastInterimAtMs = 0
  private turnMaxInterimGapMs = 0
  private connectStartMs = 0
  private wsCreatedMs = 0
  private wsReadyMs = 0

  private latestInterim = ''
  private latestStable = ''
  private latestStash = ''
  private speechRec: SpeechRecLike | null = null

  constructor(callbacks: FlowAudioCallbacks) {
    this.callbacks = callbacks
  }

  setCallbacks(callbacks: FlowAudioCallbacks) {
    this.callbacks = callbacks
  }

  setActiveConsumer(active: boolean) {
    this.hasActiveConsumer = active
  }

  isReady(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN && this.wsReady)
  }

  isMicReady(): boolean {
    if (!this.audioCtx || !this.workletNode || !this.stream) return false
    const tracks = this.stream.getAudioTracks()
    return tracks.length > 0 && tracks.every((t) => t.readyState === 'live')
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer != null) {
      globalThis.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private stopHeartbeat() {
    if (this.heartbeatTimer != null) {
      globalThis.clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    if (this.pongTimeoutTimer != null) {
      globalThis.clearTimeout(this.pongTimeoutTimer)
      this.pongTimeoutTimer = null
    }
  }

  private startHeartbeat(epoch: number) {
    this.stopHeartbeat()
    this.lastPongAt = Date.now()
    this.heartbeatTimer = globalThis.setInterval(() => {
      if (epoch !== this.wsEpoch || !this.ws || !this.wsReady || this.ws.readyState !== WebSocket.OPEN) {
        this.stopHeartbeat()
        return
      }
      if (this.pongTimeoutTimer != null) return
      const pingSentAt = Date.now()
      this.sendWs({ type: 'proxy.ping' })
      this.pongTimeoutTimer = globalThis.setTimeout(() => {
        this.pongTimeoutTimer = null
        if (epoch !== this.wsEpoch || !this.ws || this.lastPongAt >= pingSentAt) return
        // Stale half-open connection detected: drop and let silent reconnect heal it
        traceFlow('engine', 'pong_timeout', { epoch, timeoutMs: PONG_TIMEOUT_MS }, true)
        this.closeWs(false)
        if (!this.manualClose && (this.handsfreeRunning || (this.hasActiveConsumer && !this.softMuted))) {
          this.scheduleReconnect()
        }
      }, PONG_TIMEOUT_MS)
    }, HEARTBEAT_INTERVAL_MS)
  }

  private closeWs(intentional = true) {
    if (intentional) {
      this.manualClose = true
      this.reconnectAttempts = 0
    }
    this.wsEpoch += 1
    this.lastSentCorpus = ''
    this.clearReconnectTimer()
    this.stopHeartbeat()
    this.wsReady = false
    this.pendingCommits = []
    if (this.ws) {
      const old = this.ws
      this.ws = null
      try {
        old.onclose = null
        old.onerror = null
        old.onmessage = null
        old.close()
      } catch {
        // ignore
      }
    }
  }

  private scheduleReconnect() {
    if (this.manualClose || (!this.handsfreeRunning && (!this.hasActiveConsumer || this.softMuted))) return
    if (this.reconnectAttempts >= RECONNECT_DELAYS_MS.length) {
      const wasHandsFree = this.handsfreeRunning
      traceFlow('engine', 'reconnect_exhausted', { attempts: this.reconnectAttempts, wasHandsFree }, true)
      if (wasHandsFree) {
        this.stopHandsFree()
        this.releaseMic()
        this.callbacks.onStatus?.('closed')
        this.callbacks.onError('语音连接多次重试失败，已自动关闭自由麦，请重新开启')
      }
      return
    }
    this.clearReconnectTimer()
    const delay = RECONNECT_DELAYS_MS[Math.min(this.reconnectAttempts, RECONNECT_DELAYS_MS.length - 1)]
    this.reconnectAttempts += 1
    this.reconnectTimer = globalThis.setTimeout(() => {
      this.reconnectTimer = null
      if (this.manualClose || (!this.handsfreeRunning && (!this.hasActiveConsumer || this.softMuted))) return
      const silent = !this.handsfreeRunning || this.softMuted
      void this.ensureWs({ silent }).catch(() => {
        this.scheduleReconnect()
      })
    }, delay)
  }

  /**
   * 冲刷并标记丢弃服务端尚未 commit 的半截音频缓冲，保证下轮发言绝不被污染。
   */
  private flushAndDiscardServerBuffer() {
    const hadChunks = this.hfChunksSent > 0 || this.pttChunksSent > 0
    this.hfChunksSent = 0
    this.hfSpeechChunks = 0
    this.pttChunksSent = 0
    this.pttCommitOnReady = false
    this.pendingAudioQueue = []
    this.latestInterim = ''
    this.latestStable = ''
    this.latestStash = ''
    if (hadChunks && this.ws && this.wsReady && this.ws.readyState === WebSocket.OPEN) {
      this.pendingCommits.push({ onsetPerfMs: this.onsetPerfMs, releasePerfMs: null, discard: true })
      this.sendWs({ type: 'input_audio_buffer.commit' })
    }
  }

  /**
   * 切换收音模式：绝不断开 WebSocket，0ms 瞬切！
   */
  setMode(mode: FlowCaptureMode) {
    if (this.mode === mode) return
    const prev = this.mode
    this.mode = mode
    traceFlow('engine', 'mode_switch', { from: prev, to: mode, wsReady: this.isReady(), micReady: this.isMicReady() }, true)
    if (prev === 'handsfree' && (this.hfChunksSent > 0 || this.speakingNow)) {
      this.speakingNow = false
      this.silenceStartMs = 0
      this.preRollRing = []
      this.flushAndDiscardServerBuffer()
    } else if (prev === 'ptt' && this.pttChunksSent > 0 && !this.pttWanted) {
      this.flushAndDiscardServerBuffer()
    }
  }

  /**
   * 软静音开关（窗口失焦 / 后台标签页 / 切出画布路由）：
   * - true：停推音频帧（零计费），清空 preRoll，若正处于句中则冲刷丢弃半截缓冲；不断 WS、不关麦！
   * - false：立刻恢复拾音；若期间 WS 意外断开，则在后台静默重连。
   */
  setSoftMuted(muted: boolean) {
    if (this.softMuted === muted) return
    this.softMuted = muted
    traceFlow('engine', 'soft_mute', { muted, mode: this.mode, hadChunks: this.hfChunksSent > 0 || this.pttChunksSent > 0 }, true)
    if (muted) {
      this.preRollRing = []
      this.speakingNow = false
      this.silenceStartMs = 0
      this.callbacks.onLevel(0)
      if (this.hfChunksSent > 0 || this.pttChunksSent > 0) {
        this.flushAndDiscardServerBuffer()
      }
      if (this.speechRec) {
        try {
          this.speechRec.abort()
        } catch {
          // ignore
        }
      }
    } else {
      if (this.handsfreeRunning && !this.isReady() && !this.manualClose) {
        void this.ensureWs({ silent: true }).catch(() => {
          this.scheduleReconnect()
        })
      }
      if (this.handsfreeRunning && this.speechRec) {
        try {
          this.speechRec.start()
        } catch {
          // ignore
        }
      }
    }
  }

  private async ensureMic(): Promise<void> {
    if (this.isMicReady() && this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume()
      }
      return
    }
    if (this.micPromise) return this.micPromise
    this.micPromise = this.acquireMic().finally(() => {
      this.micPromise = null
    })
    return this.micPromise
  }

  private async acquireMic(): Promise<void> {
    const tMicStart = performance.now()
    // Clean up any stale ended stream before re-acquiring
    if (this.workletNode || this.stream || this.audioCtx) {
      this.releaseMic()
    }
    const epoch = ++this.micEpoch
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    })
    if (epoch !== this.micEpoch) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop()
        } catch {
          // ignore
        }
      })
      return
    }

    let audioCtx: AudioContext | null = null
    let workletUrl: string | null = null
    try {
      audioCtx = new AudioContext()
      workletUrl = URL.createObjectURL(new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' }))
      await audioCtx.audioWorklet.addModule(workletUrl)
      if (epoch !== this.micEpoch) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop()
          } catch {
            // ignore
          }
        })
        void audioCtx.close().catch(() => {})
        return
      }
      const source = audioCtx.createMediaStreamSource(stream)
      const workletNode = new AudioWorkletNode(audioCtx, 'pcm16-resampler')
      workletNode.port.onmessage = (e) => {
        const { pcm, rms } = e.data as { pcm?: ArrayBuffer; rms: number }
        this.handleWorkletFrame(pcm, rms)
      }
      source.connect(workletNode)

      this.stream = stream
      this.audioCtx = audioCtx
      this.workletNode = workletNode
      traceFlow('engine', 'mic_ready', {
        micMs: Math.round(performance.now() - tMicStart),
        sampleRate: audioCtx.sampleRate,
      }, true)
    } catch (err) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop()
        } catch {
          // ignore
        }
      })
      if (audioCtx) {
        void audioCtx.close().catch(() => {})
      }
      throw err
    } finally {
      if (workletUrl) {
        try {
          URL.revokeObjectURL(workletUrl)
        } catch {
          // ignore
        }
      }
    }
  }

  private emitLevelThrottled(val: number) {
    const now = performance.now()
    if (val === 0 && this.lastLevelEmitVal === 0) return
    if (val !== 0 && now - this.lastLevelEmitMs < LEVEL_THROTTLE_MS && Math.abs(val - this.lastLevelEmitVal) < 0.025) {
      return
    }
    this.lastLevelEmitMs = now
    this.lastLevelEmitVal = val
    this.callbacks.onLevel(val)
  }

  private handleWorkletFrame(pcm: ArrayBuffer | undefined, rms: number) {
    if (this.softMuted) {
      this.emitLevelThrottled(0)
      return
    }

    const normLevel = Math.min(1, rms * 10)
    this.emitLevelThrottled(this.activePtt || this.pttWanted || this.handsfreeRunning ? normLevel : 0)
    if (!pcm) return

    if (this.mode === 'ptt') {
      if (!this.activePtt && !this.pttWanted) return
      if (this.ws && this.wsReady && this.ws.readyState === WebSocket.OPEN) {
        this.pttChunksSent += 1
        this.sendWs({ type: 'input_audio_buffer.append', audio: int16BufferToBase64(pcm) })
      } else if (this.pendingAudioQueue.length < PENDING_AUDIO_CAP) {
        this.pendingAudioQueue.push(pcm)
      }
      return
    }

    if (!this.handsfreeRunning) return
    const now = performance.now()

    // 自适应噪声底噪 + 动态双阈值滞后门控
    if (!this.speakingNow && rms < 0.035) {
      this.noiseFloor = Math.max(0.0018, Math.min(0.025, 0.96 * this.noiseFloor + 0.04 * rms))
    }
    const startThresh = Math.max(0.0065, this.noiseFloor * 2.35)
    const holdThresh = Math.max(
      0.0045,
      this.noiseFloor * 1.65,
      Math.min(this.utterancePeakRms * 0.22, 0.020),
    )

    if (!this.speakingNow) {
      if (rms >= startThresh) {
        this.speakingNow = true
        this.onsetPerfMs = now
        this.releasePerfMs = null
        this.lastVoiceMs = now
        this.silenceStartMs = 0
        this.hfChunksSent = 0
        this.hfSpeechChunks = 1
        // 清空上一轮可能残留的 interim，防止污染本轮 onLocalPause
        this.latestInterim = ''
        this.latestStable = ''
        this.latestStash = ''
        this.utterancePeakRms = rms
        this.utteranceRmsSum = rms
        this.utteranceRmsCount = 1
        this.turnInterimCount = 0
        this.turnFirstInterimAtMs = 0
        this.turnLastInterimAtMs = 0
        this.turnMaxInterimGapMs = 0
        this.callbacks.onSpeechStart?.(now)

        // 先冲刷 300ms Pre-Roll 缓冲，再推当前触发帧，彻底杜绝首字吞音
        const preRollCount = this.preRollRing.length
        const batch = [...this.preRollRing, pcm]
        this.preRollRing = []
        for (const chunk of batch) {
          this.pushHfAudioChunk(chunk)
        }
        traceFlow('vad', 'speech_start', {
          rms: Number(rms.toFixed(4)),
          noiseFloor: Number(this.noiseFloor.toFixed(4)),
          startThresh: Number(startThresh.toFixed(4)),
          holdThresh: Number(holdThresh.toFixed(4)),
          preRollChunks: preRollCount,
        })
      } else {
        // 保持最近 6 个 50ms 块（300ms）
        this.preRollRing.push(pcm)
        if (this.preRollRing.length > PRE_ROLL_CAP) this.preRollRing.shift()
      }
      return
    }

    // speakingNow === true
    if (rms > this.utterancePeakRms) this.utterancePeakRms = rms
    this.utteranceRmsSum += rms
    this.utteranceRmsCount += 1

    const dynHoldThresh = Math.max(
      0.0045,
      this.noiseFloor * 1.65,
      Math.min(this.utterancePeakRms * 0.22, 0.020),
    )
    const isVoiceHold = rms >= dynHoldThresh
    if (isVoiceHold) {
      this.hfSpeechChunks += 1
      this.lastVoiceMs = now
      this.silenceStartMs = 0
      this.pushHfAudioChunk(pcm)
    } else {
      if (this.silenceStartMs === 0) this.silenceStartMs = now
      const silenceDur = now - this.silenceStartMs

      const pauseCommitMs = this.routerBusy ? HF_PAUSE_COMMIT_BUSY_MS : HF_PAUSE_COMMIT_IDLE_MS
      if (silenceDur < pauseCommitMs) {
        this.pushHfAudioChunk(pcm)
      } else {
        // 停顿达到动态阈值（忙 320ms / 闲 380ms）：精准手动 commit 收口
        this.finishHandsFreeUtterance(false)
        return
      }
    }

    // 安全最大时长保护（避免持续风扇/环境噪声卡死在同一句）
    if (now - this.onsetPerfMs >= HF_MAX_UTTERANCE_MS) {
      this.noiseFloor = Math.min(0.025, this.noiseFloor * 1.3)
      this.finishHandsFreeUtterance(true)
    }
  }

  /** 协调器同步当前是否有在途路由：忙时收口 320ms 更紧凑，闲时 380ms 防断句 */
  setRouterBusy(busy: boolean) {
    this.routerBusy = Boolean(busy)
  }

  private pushHfAudioChunk(pcm: ArrayBuffer) {
    if (this.ws && this.wsReady && this.ws.readyState === WebSocket.OPEN) {
      this.hfChunksSent += 1
      this.sendWs({ type: 'input_audio_buffer.append', audio: int16BufferToBase64(pcm) })
    } else if (this.pendingAudioQueue.length < PENDING_AUDIO_CAP) {
      this.pendingAudioQueue.push(pcm)
      this.hfChunksSent += 1
    }
  }

  private finishHandsFreeUtterance(hitSafetyCap: boolean) {
    const chunks = this.hfChunksSent
    const speechChunks = this.hfSpeechChunks
    const hasInterim = Boolean(this.latestInterim.trim())
    const durationMs = this.onsetPerfMs ? Math.max(0, Math.round(performance.now() - this.onsetPerfMs)) : 0
    const avgRms = this.utteranceRmsCount > 0 ? this.utteranceRmsSum / this.utteranceRmsCount : 0
    const maxRms = this.utterancePeakRms
    const finalHoldThresh = Math.max(
      0.0045,
      this.noiseFloor * 1.65,
      Math.min(maxRms * 0.22, 0.020),
    )
    const wsOpen = Boolean(this.ws && this.wsReady && this.ws.readyState === WebSocket.OPEN)
    const isKnockDrop = speechChunks < 2 && !hasInterim && !hitSafetyCap
    const commitOnset = this.onsetPerfMs

    this.speakingNow = false
    this.silenceStartMs = 0
    this.hfChunksSent = 0
    this.hfSpeechChunks = 0
    this.utterancePeakRms = 0
    this.utteranceRmsSum = 0
    this.utteranceRmsCount = 0

    if (chunks <= 0) return

    traceFlow('vad', 'speech_end', {
      durationMs,
      chunksSent: chunks,
      speechChunks,
      avgRms: Number(avgRms.toFixed(4)),
      maxRms: Number(maxRms.toFixed(4)),
      noiseFloor: Number(this.noiseFloor.toFixed(4)),
      holdThresh: Number(finalHoldThresh.toFixed(4)),
      reason: hitSafetyCap ? 'safety_cap' : isKnockDrop ? 'knock_filter' : wsOpen ? 'silence_commit' : 'ws_not_ready_drop',
      hadInterim: hasInterim,
      interimCount: this.turnInterimCount,
    }, true)

    // 单帧敲击/咳嗽尖峰过滤：正常冲刷服务端缓冲并静默丢弃结果
    if (isKnockDrop) {
      if (wsOpen) {
        this.pendingCommits.push({ onsetPerfMs: commitOnset, releasePerfMs: null, discard: true })
        this.sendWs({ type: 'input_audio_buffer.commit' })
      } else {
        this.pendingAudioQueue = []
      }
      this.latestInterim = ''
      this.latestStable = ''
      this.latestStash = ''
      return
    }

    const commitRelease = performance.now()
    this.releasePerfMs = commitRelease
    if (wsOpen) {
      this.pendingCommits.push({ onsetPerfMs: commitOnset, releasePerfMs: commitRelease, discard: false })
      this.sendWs({ type: 'input_audio_buffer.commit' })
    } else {
      // 未就绪时丢弃陈旧队列，避免重连后污染下一轮指令
      this.pendingAudioQueue = []
    }
  }

  /**
   * 仅释放麦克风硬件（消除浏览器红点），不销毁 WebSocket 状态管理。
   */
  releaseMic(): void {
    this.micEpoch += 1
    this.preRollRing = []
    this.speakingNow = false
    this.silenceStartMs = 0
    this.callbacks.onLevel(0)
    try {
      this.workletNode?.disconnect()
    } catch {
      // ignore
    }
    this.workletNode = null
    this.stream?.getTracks().forEach((t) => {
      try {
        t.stop()
      } catch {
        // ignore
      }
    })
    this.stream = null
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {})
      this.audioCtx = null
    }
    if (this.workletUrl) {
      try {
        URL.revokeObjectURL(this.workletUrl)
      } catch {
        // ignore
      }
      this.workletUrl = null
    }
  }

  /**
   * 后台静默预建连（进入画布后立即预热，零音频计费）。
   */
  prewarmWs(): Promise<void> {
    if (this.isReady()) return Promise.resolve()
    return this.ensureWs({ silent: true })
  }

  /**
   * Single-Flight 建连：无论是 CONNECTING 还是 OPEN&&!wsReady 阶段，并发调用全部复用同一个 Promise。
   */
  ensureWs(options?: { silent?: boolean }): Promise<void> {
    if (this.isReady()) return Promise.resolve()
    if (this.connectPromise) return this.connectPromise
    const silent = Boolean(options?.silent)
    this.connectPromise = this.connectWithRetry(silent).finally(() => {
      this.connectPromise = null
    })
    return this.connectPromise
  }

  private async connectWithRetry(silent: boolean): Promise<void> {
    let lastErr: unknown = null
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.connectOnce(silent)
        return
      } catch (err) {
        lastErr = err
        if (this.manualClose) break
        if (attempt === 0) {
          await new Promise((r) => globalThis.setTimeout(r, HANDSHAKE_RETRY_DELAY_MS))
        }
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('ASR 握手超时')
  }

  private connectOnce(silent: boolean): Promise<void> {
    // 清理上一条残余连接，但保持 manualClose = false
    if (this.ws) {
      this.closeWs(false)
    }
    this.manualClose = false
    const epoch = ++this.wsEpoch
    let sessionUpdateSent = false
    this.connectStartMs = performance.now()
    this.wsCreatedMs = 0
    this.wsReadyMs = 0

    if (!silent && !this.wsReady) {
      this.callbacks.onStatus?.('connecting')
    }

    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('token') || '' : ''
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const url = `${proto}//${window.location.host}/api/flow/asr/ws?token=${encodeURIComponent(token)}`

    return new Promise<void>((resolve, reject) => {
      let ws: WebSocket
      try {
        ws = new WebSocket(url)
      } catch (err) {
        reject(err instanceof Error ? err : new Error('无法创建 ASR WebSocket'))
        return
      }
      this.ws = ws
      this.wsReady = false
      let settled = false

      const finishReject = (err: Error) => {
        if (settled) return
        settled = true
        globalThis.clearTimeout(timer)
        if (epoch === this.wsEpoch && this.ws === ws) {
          this.wsReady = false
          this.ws = null
          this.stopHeartbeat()
        }
        try {
          ws.onclose = null
          ws.onerror = null
          ws.onmessage = null
          ws.close()
        } catch {
          // ignore
        }
        reject(err)
      }

      const finishResolve = () => {
        if (settled) return
        settled = true
        globalThis.clearTimeout(timer)
        resolve()
      }

      const timer = globalThis.setTimeout(() => {
        finishReject(new Error('ASR 握手超时'))
      }, HANDSHAKE_TIMEOUT_MS)

      ws.onmessage = (ev) => {
        if (epoch !== this.wsEpoch || this.ws !== ws) return
        let msg: any
        try {
          msg = JSON.parse(String(ev.data))
        } catch {
          return
        }
        const type = String(msg?.type || '')

        if (type === 'proxy.pong') {
          this.lastPongAt = Date.now()
          if (this.pongTimeoutTimer != null) {
            globalThis.clearTimeout(this.pongTimeoutTimer)
            this.pongTimeoutTimer = null
          }
          return
        }

        if (type === 'proxy.error') {
          const errMsg = String(msg?.message || 'ASR 代理错误')
          traceFlow('engine', 'ws_error', { source: 'proxy.error', code: msg?.code, message: errMsg, settled }, true)
          if (!settled) {
            finishReject(new Error(errMsg))
          } else {
            this.callbacks.onError(errMsg)
          }
          return
        }

        if (type === 'session.created') {
          this.wsCreatedMs = performance.now()
          if (!sessionUpdateSent) {
            sessionUpdateSent = true
            this.sendUnifiedSessionUpdate(ws)
          }
          return
        }

        if (type === 'session.updated') {
          const wasReady = this.wsReady
          this.wsReady = true
          this.wsReadyMs = performance.now()
          this.reconnectAttempts = 0
          if (!wasReady) {
            this.startHeartbeat(epoch)
            traceFlow('engine', 'ws_ready', {
              createdMs: this.wsCreatedMs ? Math.round(this.wsCreatedMs - this.connectStartMs) : -1,
              readyMs: Math.round(this.wsReadyMs - this.connectStartMs),
              silent,
              pendingFlushed: this.pendingAudioQueue.length,
            }, true)
          }
          // 冲刷握手期间暂存的音频块（PTT 与自由麦共用）
          if (this.pendingAudioQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
            while (this.pendingAudioQueue.length > 0) {
              const buf = this.pendingAudioQueue.shift()!
              if (this.mode === 'ptt') this.pttChunksSent += 1
              this.sendWs({ type: 'input_audio_buffer.append', audio: int16BufferToBase64(buf) })
            }
          }
          if (this.pttCommitOnReady && ws.readyState === WebSocket.OPEN) {
            this.pttCommitOnReady = false
            if (this.pttChunksSent > 0) {
              this.pttChunksSent = 0
              this.pendingCommits.push({ onsetPerfMs: this.onsetPerfMs, releasePerfMs: this.releasePerfMs, discard: false })
              this.sendWs({ type: 'input_audio_buffer.commit' })
            }
          }
          if (!wasReady) {
            this.callbacks.onStatus?.('ready')
          }
          finishResolve()
          return
        }

        this.handleAsrDataEvent(msg)
      }

      ws.onerror = () => {
        if (epoch !== this.wsEpoch || this.ws !== ws) return
        traceFlow('engine', 'ws_error', { source: 'ws.onerror', elapsedMs: Math.round(performance.now() - this.connectStartMs) }, true)
        finishReject(new Error('ASR WebSocket 连接失败'))
      }

      ws.onclose = (ev) => {
        if (epoch !== this.wsEpoch || this.ws !== ws) return
        traceFlow('engine', 'ws_close', { code: ev?.code ?? -1, reason: ev?.reason || '', wasReady: this.wsReady, manualClose: this.manualClose }, true)
        this.wsReady = false
        this.ws = null
        this.stopHeartbeat()
        this.callbacks.onStatus?.('closed')
        if (!settled) {
          finishReject(new Error('ASR 连接已关闭'))
          return
        }
        if (!this.manualClose && (this.handsfreeRunning || (this.hasActiveConsumer && !this.softMuted))) {
          this.scheduleReconnect()
        }
      }
    })
  }

  private handleAsrDataEvent(ev: any) {
    const type = String(ev?.type || '')
    if (type === 'conversation.item.input_audio_transcription.text') {
      const stable = String(ev.text || '')
      const stash = String(ev.stash || '')
      const full = `${stable}${stash}`.trim()
      if (full) {
        const now = performance.now()
        if (this.turnInterimCount === 0) {
          this.turnFirstInterimAtMs = now
          this.turnLastInterimAtMs = now
          this.turnMaxInterimGapMs = 0
          traceFlow('asr', 'interim_first', {
            onsetToFirstInterimMs: this.onsetPerfMs ? Math.round(now - this.onsetPerfMs) : -1,
            textLen: full.length,
            preview: full.slice(0, 40),
          })
        } else {
          const gap = Math.round(now - this.turnLastInterimAtMs)
          if (gap > this.turnMaxInterimGapMs) this.turnMaxInterimGapMs = gap
          this.turnLastInterimAtMs = now
          if (this.speakingNow && gap > INTERIM_GAP_WARN_MS) {
            traceFlow('asr', 'interim_gap_warn', {
              gapMs: gap,
              interimCount: this.turnInterimCount + 1,
              preview: full.slice(0, 60),
            })
          }
        }
        this.turnInterimCount += 1
        this.latestStable = stable
        this.latestStash = stash
        this.latestInterim = full
        this.callbacks.onInterim(full, this.onsetPerfMs || now, stable, stash)
      }
      return
    }
    if (type === 'conversation.item.input_audio_transcription.completed') {
      const now = performance.now()
      const meta = this.pendingCommits.shift() || {
        onsetPerfMs: this.onsetPerfMs || now,
        releasePerfMs: this.releasePerfMs,
        discard: false,
      }
      if (meta.discard) {
        if (!this.speakingNow) {
          this.latestInterim = ''
          this.latestStable = ''
          this.latestStash = ''
          this.turnInterimCount = 0
          this.turnFirstInterimAtMs = 0
          this.turnLastInterimAtMs = 0
          this.turnMaxInterimGapMs = 0
        }
        return
      }
      const fallbackInterim = !this.speakingNow ? this.latestInterim : ''
      const transcript = String(ev.transcript || fallbackInterim || '').trim()
      const onsetMs = meta.onsetPerfMs || now
      const releaseMs = meta.releasePerfMs
      const onsetToFinalMs = onsetMs ? Math.round(now - onsetMs) : -1
      const releaseToFinalMs = releaseMs != null ? Math.round(now - releaseMs) : null
      traceFlow('asr', 'asr_final', {
        rawText: transcript.slice(0, 120),
        onsetToFinalMs,
        releaseToFinalMs,
        interimCount: this.turnInterimCount,
        firstInterimLagMs: this.onsetPerfMs && this.turnFirstInterimAtMs
          ? Math.round(this.turnFirstInterimAtMs - this.onsetPerfMs)
          : -1,
        maxInterimGapMs: this.turnMaxInterimGapMs,
      }, true)
      if (!this.speakingNow) {
        this.latestInterim = ''
        this.latestStable = ''
        this.latestStash = ''
        this.turnInterimCount = 0
        this.turnFirstInterimAtMs = 0
        this.turnLastInterimAtMs = 0
        this.turnMaxInterimGapMs = 0
      }
      if (transcript) {
        this.callbacks.onFinal(transcript, onsetMs, releaseMs)
      }
      if (this.pendingCommits.length === 0) {
        this.releasePerfMs = null
      }
      return
    }
    if (type === 'error') {
      const msg = ev?.error?.message || 'ASR 识别出错'
      const low = String(msg).toLowerCase()
      // 服务端对 commit 报错时不会再下发 completed；必须同步弹栈 pendingCommits，防止 discard 占位永久吃掉下一句真人语音
      const dropped = this.pendingCommits.length > 0 ? this.pendingCommits.shift() : undefined
      if (this.pendingCommits.length === 0 && !this.speakingNow) {
        this.latestInterim = ''
        this.latestStable = ''
        this.latestStash = ''
        this.releasePerfMs = null
      }
      traceFlow('asr', 'asr_error', {
        message: String(msg),
        droppedCommitDiscard: dropped?.discard ?? null,
        remainingPendingCommits: this.pendingCommits.length,
      }, true)
      if (!dropped?.discard && !low.includes('too small') && !low.includes('empty')) {
        this.callbacks.onError(msg)
      }
    }
  }

  /**
   * 当项目切换或画布节点/素材标题变化时，热同步已就绪 ASR 会话的热词词表（零重连）。
   */
  syncHotwordCorpus(): void {
    if (!this.ws || !this.wsReady || this.ws.readyState !== WebSocket.OPEN) return
    if (this.speakingNow || this.activePtt || this.pttWanted) return
    const corpus = this.callbacks.getCorpusText?.()?.trim() || ''
    if (corpus === this.lastSentCorpus) return
    this.sendUnifiedSessionUpdate(this.ws)
  }

  /**
   * 策略 A：双模式统一使用 turn_detection: null，切模式 0ms 零重连，零静音计费。
   */
  private sendUnifiedSessionUpdate(ws: WebSocket) {
    if (ws.readyState !== WebSocket.OPEN) return
    const corpus = this.callbacks.getCorpusText?.()?.trim() || ''
    this.lastSentCorpus = corpus
    const transcription: Record<string, any> = { language: 'zh' }
    if (corpus) {
      transcription.corpus = { text: corpus }
    }
    ws.send(
      JSON.stringify({
        type: 'session.update',
        session: {
          modalities: ['text'],
          input_audio_format: 'pcm',
          sample_rate: 16000,
          input_audio_transcription: transcription,
          turn_detection: null,
        },
      }),
    )
  }

  private sendWs(obj: Record<string, any>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj))
    }
  }

  async startPtt(useBrowserFallback = false): Promise<void> {
    this.mode = 'ptt'
    this.softMuted = false
    this.manualClose = false
    this.reconnectAttempts = 0
    this.pttWanted = true
    this.pttChunksSent = 0
    this.pttCommitOnReady = false
    this.pendingAudioQueue = []
    this.onsetPerfMs = performance.now()
    this.releasePerfMs = null
    this.latestInterim = ''
    this.latestStable = ''
    this.latestStash = ''
    this.turnInterimCount = 0
    this.turnFirstInterimAtMs = 0
    this.turnLastInterimAtMs = 0
    this.turnMaxInterimGapMs = 0
    this.callbacks.onSpeechStart?.(this.onsetPerfMs)

    if (useBrowserFallback) {
      if (!this.pttWanted) return
      this.startBrowserRec()
      this.activePtt = true
      return
    }
    // 并行拉起麦克风与 WebSocket（已热备时均为 0ms）
    await Promise.all([this.ensureMic(), this.ensureWs({ silent: true })])
    if (!this.pttWanted) {
      this.pendingAudioQueue = []
      return
    }
    this.activePtt = true
  }

  commitPtt(useBrowserFallback = false): boolean {
    this.pttWanted = false
    const hadPending = this.pendingAudioQueue.length > 0
    if (!this.activePtt && !hadPending) {
      this.callbacks.onLevel(0)
      return false
    }
    this.activePtt = false
    this.releasePerfMs = performance.now()
    this.callbacks.onLevel(0)

    if (useBrowserFallback) {
      this.speechRec?.stop()
      return true
    }

    if (!this.ws || !this.wsReady || this.ws.readyState !== WebSocket.OPEN) {
      if (hadPending) {
        // 握手尚在收尾：待 session.updated 后立刻冲刷并 commit，绝不丢话
        this.pttCommitOnReady = true
        return true
      }
      return false
    }

    if (this.pendingAudioQueue.length > 0) {
      while (this.pendingAudioQueue.length > 0) {
        const buf = this.pendingAudioQueue.shift()!
        this.pttChunksSent += 1
        this.sendWs({ type: 'input_audio_buffer.append', audio: int16BufferToBase64(buf) })
      }
    }
    if (this.pttChunksSent > 0) {
      this.pttChunksSent = 0
      this.pendingCommits.push({ onsetPerfMs: this.onsetPerfMs, releasePerfMs: this.releasePerfMs, discard: false })
      this.sendWs({ type: 'input_audio_buffer.commit' })
      return true
    }
    return false
  }

  async startHandsFree(useBrowserFallback = false): Promise<void> {
    this.mode = 'handsfree'
    this.softMuted = false
    this.manualClose = false
    this.reconnectAttempts = 0
    this.handsfreeRunning = true
    this.speakingNow = false
    this.silenceStartMs = 0
    this.preRollRing = []
    this.hfChunksSent = 0
    this.hfSpeechChunks = 0
    this.latestInterim = ''
    this.latestStable = ''
    this.latestStash = ''

    if (useBrowserFallback) {
      this.startBrowserRec(true)
      return
    }

    const alreadyWarm = this.isReady() && this.isMicReady()
    if (!alreadyWarm && !this.isReady()) {
      this.callbacks.onStatus?.('connecting')
    }
    // 并行拉起麦克风与 WebSocket（已热备时 0ms 直接返回，不闪“正在连接”）
    try {
      await Promise.all([this.ensureMic(), this.ensureWs({ silent: alreadyWarm })])
    } catch (err) {
      this.stopHandsFree()
      this.releaseMic()
      throw err
    }
    if (!this.handsfreeRunning) return
    if (this.isReady()) {
      this.callbacks.onStatus?.('ready')
    }
  }

  stopHandsFree(): void {
    this.handsfreeRunning = false
    this.speakingNow = false
    this.silenceStartMs = 0
    this.preRollRing = []
    this.clearReconnectTimer()
    this.callbacks.onLevel(0)
    if (this.hfChunksSent > 0) {
      this.flushAndDiscardServerBuffer()
    }
    this.speechRec?.abort()
    this.speechRec = null
  }

  private startBrowserRec(continuous = false) {
    const W = window as any
    const Ctor = W.SpeechRecognition || W.webkitSpeechRecognition
    if (!Ctor) {
      this.callbacks.onError('当前浏览器不支持原生语音识别')
      return
    }
    this.speechRec?.abort()
    const rec: SpeechRecLike = new Ctor()
    rec.lang = 'zh-CN'
    rec.continuous = continuous
    rec.interimResults = true
    rec.onresult = (ev: any) => {
      if (this.softMuted) return
      let interim = ''
      let finalStr = ''
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i]
        if (res.isFinal) finalStr += res[0].transcript
        else interim += res[0].transcript
      }
      if (interim) {
        const t = interim.trim()
        this.latestInterim = t
        this.callbacks.onInterim(t, this.onsetPerfMs || performance.now(), '', t)
      }
      if (finalStr.trim()) {
        this.latestInterim = ''
        this.callbacks.onFinal(finalStr.trim(), this.onsetPerfMs || performance.now(), this.releasePerfMs)
        this.releasePerfMs = null
      }
    }
    rec.onerror = (ev: any) => {
      if (ev?.error !== 'aborted' && ev?.error !== 'no-speech') {
        this.callbacks.onError(`浏览器识别错误: ${ev.error}`)
      }
    }
    rec.onend = () => {
      if (continuous && this.handsfreeRunning && !this.softMuted) {
        try {
          rec.start()
        } catch {
          // ignore
        }
      }
    }
    this.speechRec = rec
    rec.start()
  }

  /** 消费者卸载/切离路由时的彻底回收：停自由麦与 PTT、关闭 WS 与 20s 心跳、立即释放麦克风 */
  detachSession(): void {
    this.activePtt = false
    this.pttWanted = false
    this.pttChunksSent = 0
    this.pttCommitOnReady = false
    this.pendingAudioQueue = []
    this.stopHandsFree()
    this.closeWs(true)
    this.releaseMic()
  }

  dispose() {
    this.activePtt = false
    this.pttWanted = false
    this.pttChunksSent = 0
    this.pttCommitOnReady = false
    this.pendingAudioQueue = []
    this.handsfreeRunning = false
    this.hfChunksSent = 0
    this.hfSpeechChunks = 0
    this.preRollRing = []
    this.pendingCommits = []
    this.speechRec?.abort()
    this.speechRec = null
    this.closeWs(true)
    this.releaseMic()
  }
}

// ============================================================
// 全局常驻单例消费者管理（脱离 React 路由与 StrictMode 生命周期）
// 离开画布 → 显式停麦、释放麦克风硬件并关闭 WS 与 20s 心跳，杜绝幽灵热麦与后台无限重连
// ============================================================

let sharedEngine: FlowAudioEngine | null = null
let activeConsumerId = 0
let idleMicReleaseMs = 5 * 60 * 1000
let idleMicReleaseTimer: ReturnType<typeof setTimeout> | null = null
let beforeUnloadBound = false

function clearIdleMicTimer() {
  if (idleMicReleaseTimer != null) {
    globalThis.clearTimeout(idleMicReleaseTimer)
    idleMicReleaseTimer = null
  }
}

export function setFlowAudioIdleMicReleaseMs(ms: number) {
  idleMicReleaseMs = Math.max(0, ms)
}

export function attachFlowAudioConsumer(callbacks: FlowAudioCallbacks): {
  engine: FlowAudioEngine
  detach: () => void
} {
  clearIdleMicTimer()
  const myId = ++activeConsumerId

  if (!sharedEngine) {
    sharedEngine = new FlowAudioEngine(callbacks)
  } else {
    sharedEngine.setCallbacks(callbacks)
  }
  sharedEngine.setActiveConsumer(true)
  // 不盲目 setSoftMuted(false)：仅由新挂载 UI 显式调用 startHandsFree / startPtt 时解除静音

  if (!beforeUnloadBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    beforeUnloadBound = true
    window.addEventListener('beforeunload', () => {
      clearIdleMicTimer()
      sharedEngine?.dispose()
      sharedEngine = null
    })
  }

  const engine = sharedEngine
  let detached = false

  return {
    engine,
    detach: () => {
      if (detached) return
      detached = true
      // 仅当前活跃消费者卸载时才执行彻底停麦、断 WS 与清心跳（防止 StrictMode 双挂载误伤新消费者）
      if (activeConsumerId !== myId) return
      clearIdleMicTimer()
      engine.setActiveConsumer(false)
      engine.setSoftMuted(true)
      engine.setCallbacks(NOOP_CALLBACKS)
      engine.detachSession()
    },
  }
}

/** 仅用于自动化单元测试清理模块级单例 */
export function resetSharedFlowAudioEngineForTest() {
  clearIdleMicTimer()
  sharedEngine?.dispose()
  sharedEngine = null
  activeConsumerId = 0
}

// Vite HMR 安全清理：模块热替换时释放旧单例 WS 与麦克风，防止孤儿连接堆积
if (typeof import.meta !== 'undefined' && (import.meta as any).hot) {
  ;(import.meta as any).hot.dispose(() => {
    clearIdleMicTimer()
    sharedEngine?.dispose()
    sharedEngine = null
    activeConsumerId = 0
  })
}
