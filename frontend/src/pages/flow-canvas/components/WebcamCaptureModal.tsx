import { useEffect, useRef, useState } from 'react'
import { Camera, Circle, Square, Upload, X } from 'lucide-react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'

/**
 * 篇章 3：纯净摄像头动作参考录制弹窗
 * - 录制完成后上传至 /upload-ephemeral（不污染正式素材库），自动落位动作参考视频节点并连线接入原分镜
 * - 若设备无摄像头或权限被拒，自动降级支持本地视频文件选取直连
 */
export default function WebcamCaptureModal() {
  const { webcamModalOpen, webcamTargetNodeId, closeWebcamCapture, showToast } = useCanvasUiStore()
  const { uploadEphemeralBlob } = useCanvasVaultStore()
  const { addWebcamVideoNode } = useCanvasGraphStore()

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const fileRef = useRef<HTMLInputElement | null>(null)

  const [camError, setCamError] = useState<string | null>(null)
  const [recording, setRecording] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    if (!webcamModalOpen) return
    let cancelled = false
    setCamError(null)
    setRecording(false)
    setElapsedSec(0)

    const startCam = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamError('当前浏览器不支持摄像头访问，请直接上传一段本地动作参考视频。')
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
        }
      } catch {
        if (!cancelled) {
          setCamError('未检测到可用摄像头或权限被拒绝，可直接使用本地视频作为动作参考。')
        }
      }
    }
    void startCam()

    return () => {
      cancelled = true
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop()
        } catch {
          // ignore
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
    }
  }, [webcamModalOpen])

  useEffect(() => {
    if (!recording) return
    const t = window.setInterval(() => setElapsedSec((s) => Number((s + 0.1).toFixed(1))), 100)
    return () => window.clearInterval(t)
  }, [recording])

  if (!webcamModalOpen) return null

  const startRecording = () => {
    const stream = streamRef.current
    if (!stream) return
    chunksRef.current = []
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : ''
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
    recorderRef.current = rec
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
    }
    rec.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'video/webm' })
      if (blob.size < 100) return
      setUploading(true)
      try {
        const uploaded = await uploadEphemeralBlob(blob, `webcam-motion-${Date.now()}.webm`)
        if (uploaded) {
          addWebcamVideoNode(
            { title: '录制动作视频', fileRef: uploaded.fileRef, url: uploaded.url },
            webcamTargetNodeId,
          )
          showToast('动作参考视频已接入画布')
          closeWebcamCapture()
        }
      } finally {
        setUploading(false)
      }
    }
    rec.start(250)
    setElapsedSec(0)
    setRecording(true)
  }

  const stopRecording = () => {
    setRecording(false)
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
  }

  const handleUploadFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const uploaded = await uploadEphemeralBlob(file, file.name)
      if (uploaded) {
        addWebcamVideoNode(
          { title: file.name.replace(/\.[^.]+$/, '') || '动作参考视频', fileRef: uploaded.fileRef, url: uploaded.url },
          webcamTargetNodeId,
        )
        showToast('本地动作视频已接入画布')
        closeWebcamCapture()
      }
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="fc-backdrop" onClick={() => !uploading && closeWebcamCapture()}>
      <div className="fc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fc-modal-head">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Camera size={16} />
            <strong>摄像头动作演示录制</strong>
          </div>
          <button
            type="button"
            className="fc-back-btn"
            style={{ width: 28, height: 28 }}
            disabled={uploading}
            onClick={closeWebcamCapture}
          >
            <X size={14} />
          </button>
        </div>

        <div className="fc-modal-body">
          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '16 / 9',
              borderRadius: 14,
              overflow: 'hidden',
              background: '#060606',
              border: '1px solid var(--fc-bd-hair)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            {camError ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--fc-ink-2)', fontSize: 13 }}>
                <p style={{ marginBottom: 14 }}>{camError}</p>
                <button
                  type="button"
                  className="fc-run-pill"
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={13} />
                  <span>选取本地视频接入</span>
                </button>
              </div>
            ) : (
              <video
                ref={videoRef}
                muted
                playsInline
                style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
              />
            )}

            {recording && (
              <div
                className="tabular"
                style={{
                  position: 'absolute',
                  top: 12,
                  left: 12,
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: 'rgba(6,6,6,0.78)',
                  border: '1px solid rgba(248,113,113,0.7)',
                  fontFamily: 'var(--fc-font-mono)',
                  fontSize: 12,
                  color: '#fca5a5',
                }}
              >
                ● REC {elapsedSec.toFixed(1)}s
              </div>
            )}
          </div>
        </div>

        <div className="fc-modal-foot">
          <input
            ref={fileRef}
            type="file"
            accept="video/*"
            style={{ display: 'none' }}
            onChange={handleUploadFallback}
          />
          <button
            type="button"
            className="fc-hdr-pill"
            disabled={uploading || recording}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={13} />
            <span>改选本地视频</span>
          </button>

          {!camError && (
            recording ? (
              <button
                type="button"
                className="fc-run-pill"
                style={{ background: '#f87171', color: '#060606' }}
                onClick={stopRecording}
              >
                <Square size={12} />
                <span>结束并接入分镜</span>
              </button>
            ) : (
              <button
                type="button"
                className="fc-run-pill"
                disabled={uploading}
                onClick={startRecording}
              >
                <Circle size={12} />
                <span>{uploading ? '上传接入中…' : '开始录制动作'}</span>
              </button>
            )
          )}
        </div>
      </div>
    </div>
  )
}
