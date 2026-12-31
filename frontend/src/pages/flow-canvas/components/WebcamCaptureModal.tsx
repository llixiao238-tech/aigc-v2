import { useCallback, useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import {
  SculptCameraIcon,
  SculptCloseIcon,
  SculptStopIcon,
  SculptUploadIcon,
} from './FlowSculptIcons'

/**
 * 浏览器摄像头录制视频素材弹窗（作为上传视频素材的方式之一）：
 * - 从素材库唤起时直接上传入正式素材库；从画布唤起时上传到画布工作区并落为视频素材节点
 * - 若设备无摄像头或权限被拒，可直接降级选取本地视频文件上传
 */
export default function WebcamCaptureModal() {
  const {
    webcamModalOpen,
    webcamTargetNodeId,
    webcamDestination,
    vaultFolderId,
    closeWebcamCapture,
    showToast,
  } = useCanvasUiStore(
    useShallow((s) => ({
      webcamModalOpen: s.webcamModalOpen,
      webcamTargetNodeId: s.webcamTargetNodeId,
      webcamDestination: s.webcamDestination,
      vaultFolderId: s.vaultFolderId,
      closeWebcamCapture: s.closeWebcamCapture,
      showToast: s.showToast,
    })),
  )
  const { uploadEphemeralBlob, uploadToVault } = useCanvasVaultStore(
    useShallow((s) => ({
      uploadEphemeralBlob: s.uploadEphemeralBlob,
      uploadToVault: s.uploadToVault,
    })),
  )
  const addWebcamVideoNode = useCanvasGraphStore((s) => s.addWebcamVideoNode)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const fileRef = useRef<HTMLInputElement | null>(null)
  const cancelledRef = useRef(false)
  const recordingProjectIdRef = useRef<number | null>(null)

  const [camError, setCamError] = useState<string | null>(null)
  const [recording, setRecording] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [uploading, setUploading] = useState(false)

  const abortActiveMedia = useCallback(() => {
    cancelledRef.current = true
    const rec = recorderRef.current
    recorderRef.current = null
    if (rec) {
      rec.onstop = null
      rec.ondataavailable = null
      if (rec.state !== 'inactive') {
        try {
          rec.stop()
        } catch {
          // ignore
        }
      }
    }
    chunksRef.current = []
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [])

  const handleClose = useCallback(() => {
    abortActiveMedia()
    setRecording(false)
    closeWebcamCapture()
  }, [abortActiveMedia, closeWebcamCapture])

  useEffect(() => {
    if (!webcamModalOpen) return
    let cancelled = false
    cancelledRef.current = false
    recordingProjectIdRef.current = useCanvasVaultStore.getState().projectId
    setCamError(null)
    setRecording(false)
    setElapsedSec(0)
    setUploading(false)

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
        if (cancelled || cancelledRef.current) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
        }
      } catch {
        if (!cancelled && !cancelledRef.current) {
          setCamError('未检测到可用摄像头或权限被拒绝，可直接使用本地视频作为动作参考。')
        }
      }
    }
    void startCam()

    return () => {
      cancelled = true
      abortActiveMedia()
    }
  }, [webcamModalOpen, abortActiveMedia])

  useEffect(() => {
    if (!recording) return
    const t = window.setInterval(() => setElapsedSec((s) => Number((s + 0.1).toFixed(1))), 100)
    return () => window.clearInterval(t)
  }, [recording])

  if (!webcamModalOpen) return null

  const startRecording = () => {
    const stream = streamRef.current
    if (!stream) return
    cancelledRef.current = false
    const captureProjectId = useCanvasVaultStore.getState().projectId
    recordingProjectIdRef.current = captureProjectId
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
      if (
        cancelledRef.current ||
        recordingProjectIdRef.current == null ||
        recordingProjectIdRef.current !== useCanvasVaultStore.getState().projectId
      ) {
        return
      }
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'video/webm' })
      if (blob.size < 100) return
      setUploading(true)
      try {
        const fname = `camera-${Date.now()}.webm`
        if (webcamDestination === 'vault') {
          const file = new File([blob], fname, { type: blob.type || 'video/webm' })
          const saved = await uploadToVault(file, vaultFolderId)
          if (
            cancelledRef.current ||
            recordingProjectIdRef.current !== useCanvasVaultStore.getState().projectId
          ) {
            return
          }
          if (saved) {
            showToast('录制视频已上传至素材库')
            closeWebcamCapture()
          }
        } else {
          const uploaded = await uploadEphemeralBlob(blob, fname)
          if (
            cancelledRef.current ||
            recordingProjectIdRef.current !== useCanvasVaultStore.getState().projectId
          ) {
            return
          }
          if (uploaded) {
            addWebcamVideoNode(
              { title: '录制视频', fileRef: uploaded.fileRef, url: uploaded.url },
              webcamTargetNodeId,
            )
            showToast('录制视频已放到画布')
            closeWebcamCapture()
          }
        }
      } finally {
        if (!cancelledRef.current) {
          setUploading(false)
        }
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
    const targetProjectId = useCanvasVaultStore.getState().projectId
    if (targetProjectId == null) return
    recordingProjectIdRef.current = targetProjectId
    setUploading(true)
    try {
      if (webcamDestination === 'vault') {
        const saved = await uploadToVault(file, vaultFolderId)
        if (cancelledRef.current || targetProjectId !== useCanvasVaultStore.getState().projectId) {
          return
        }
        if (saved) {
          showToast('视频素材已上传至素材库')
          closeWebcamCapture()
        }
      } else {
        const uploaded = await uploadEphemeralBlob(file, file.name)
        if (cancelledRef.current || targetProjectId !== useCanvasVaultStore.getState().projectId) {
          return
        }
        if (uploaded) {
          addWebcamVideoNode(
            { title: file.name.replace(/\.[^.]+$/, '') || '视频素材', fileRef: uploaded.fileRef, url: uploaded.url },
            webcamTargetNodeId,
          )
          showToast('本地视频已放到画布')
          closeWebcamCapture()
        }
      }
    } finally {
      if (!cancelledRef.current) {
        setUploading(false)
      }
    }
  }

  return (
    <div className="fc-backdrop" onClick={() => !uploading && handleClose()}>
      <div className="fc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="fc-modal-head">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <SculptCameraIcon size={16} />
            <strong>录制视频</strong>
          </div>
          <button
            type="button"
            className="fc-drawer-icon-btn"
            disabled={uploading}
            aria-label="关闭"
            onClick={handleClose}
          >
            <SculptCloseIcon size={13} />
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
                  className="fc-solid-cta"
                  onClick={() => fileRef.current?.click()}
                >
                  <SculptUploadIcon size={13} />
                  <span>选取本地视频</span>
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
            <SculptUploadIcon size={13} />
            <span>本地视频</span>
          </button>

          {!camError && (
            recording ? (
              <button
                type="button"
                className="fc-solid-cta"
                style={{ background: '#f87171', color: '#060606' }}
                onClick={stopRecording}
              >
                <SculptStopIcon size={11} />
                <span>{webcamDestination === 'vault' ? '结束并入库' : '结束并上画布'}</span>
              </button>
            ) : (
              <button
                type="button"
                className="fc-solid-cta"
                disabled={uploading}
                onClick={startRecording}
              >
                <span className="fc-rec-dot" aria-hidden="true" />
                <span>{uploading ? '上传中…' : '开始录制'}</span>
              </button>
            )
          )}
        </div>
      </div>
    </div>
  )
}
