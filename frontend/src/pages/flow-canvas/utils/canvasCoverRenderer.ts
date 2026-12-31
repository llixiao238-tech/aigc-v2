import { api, uploadFile } from '../../../api/client'
import { normalizeMediaUrl, resolveMediaUrl } from '../../../lib/mediaUrl'
import type {
  FlowCanvasAnnotation,
  FlowCanvasGroup,
  FlowCanvasNode,
  WorkflowEdge,
} from '../types'
import { requestVideoPoster } from './videoPosterCache'
import {
  computeGroupFrameRect,
  getGroupMemberIds,
  measureAnnotationWorldBox,
  measureNodeWorldBox,
} from './worldGeometry'

const COVER_W = 960
const COVER_H = 540
const MAX_MEDIA_LOAD_MS = 2800

function isVideoPath(ref?: string | null): boolean {
  if (!ref) return false
  return /\.(mp4|webm|mov|mkv|m4v)$/i.test(ref.split('#')[0].split('?')[0])
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    let settled = false
    const done = (res: HTMLImageElement | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(res)
    }
    const timer = window.setTimeout(() => done(null), MAX_MEDIA_LOAD_MS)
    if (url.startsWith('http://') || url.startsWith('https://')) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => done(img.naturalWidth > 0 ? img : null)
    img.onerror = () => done(null)
    img.src = url
  })
}

async function resolveNodeBitmap(node: FlowCanvasNode): Promise<{
  img: HTMLImageElement | null
  isVideo: boolean
}> {
  const raw = node.outputUrl || (node.outputFileRef ? `/api/files/${node.outputFileRef}` : '')
  if (!raw) return { img: null, isVideo: node.kind === 'VIDEO' }
  const video = node.kind === 'VIDEO' || isVideoPath(raw)
  if (video) {
    const resolved = resolveMediaUrl(raw)
    try {
      const entry = await Promise.race([
        requestVideoPoster(resolved),
        new Promise<null>((r) => window.setTimeout(() => r(null), MAX_MEDIA_LOAD_MS)),
      ])
      if (entry?.posterUrl) {
        const img = await loadHtmlImage(entry.posterUrl)
        return { img, isVideo: true }
      }
    } catch {
      // ignore video poster extraction failure
    }
    return { img: null, isVideo: true }
  }
  const thumbUrl = normalizeMediaUrl(raw, { w: 480 }) || resolveMediaUrl(raw)
  const img = await loadHtmlImage(thumbUrl)
  return { img, isVideo: false }
}

/** 计算画布视觉指纹（仅当节点排版/产物/连线/分组实质变化时才重绘封面） */
export function computeCanvasCoverSignature(
  nodes: FlowCanvasNode[],
  edges: WorkflowEdge[],
  groups: FlowCanvasGroup[],
  annotations: FlowCanvasAnnotation[],
): string {
  const nSig = nodes
    .map((n) =>
      [
        n.id,
        Math.round(n.x / 8),
        Math.round(n.y / 8),
        Math.round((n.w || 0) / 8),
        Math.round((n.h || 0) / 8),
        n.kind,
        n.outputFileRef || n.outputUrl || '',
        (n.title || '').slice(0, 18),
        (n.content || '').slice(0, 32),
      ].join(':'),
    )
    .join('|')
  const eSig = edges.map((e) => `${e.from}>${e.to}`).join(',')
  const gSig = groups.map((g) => `${g.id}:${g.label || ''}:${getGroupMemberIds(g).join('.')}`).join('|')
  const aSig = annotations
    .map((a) => `${a.id}:${a.kind}:${Math.round(a.x / 8)}:${Math.round(a.y / 8)}:${(a.text || '').slice(0, 16)}`)
    .join('|')
  return `${nSig}#${eSig}#${gSig}#${aSig}`
}

/**
 * 离屏纯数据合成「整理、适配好的 16:9 纯净画布封面截图」：
 * - 100% 不包含顶栏、工具栏、语音球、节点悬浮菜单等任何 UI 按钮
 * - 按全部节点/展板/标注的真实世界包围盒居中留白适配到 960×540
 * - 渲染纯黑暗房底色、微弱点阵、展板托盘、光学贝塞尔连线、图片/视频首帧与极简文档卡
 */
export async function renderCleanCanvasCoverBlob(
  nodes: FlowCanvasNode[],
  edges: WorkflowEdge[],
  groups: FlowCanvasGroup[],
  annotations: FlowCanvasAnnotation[],
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null
  if (nodes.length === 0 && annotations.length === 0) return null

  const nodeBoxes = new Map<string, { x: number; y: number; w: number; h: number }>()
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const n of nodes) {
    const b = measureNodeWorldBox(n, false, { preferDom: false, includeExternalHeader: false })
    const w = Math.max(40, b.maxX - b.minX)
    const h = Math.max(40, b.maxY - b.minY)
    nodeBoxes.set(n.id, { x: b.minX, y: b.minY, w, h })
    minX = Math.min(minX, b.minX)
    minY = Math.min(minY, b.minY)
    maxX = Math.max(maxX, b.maxX)
    maxY = Math.max(maxY, b.maxY)
  }

  const annBoxes = new Map<string, { x: number; y: number; w: number; h: number }>()
  for (const a of annotations) {
    const b = measureAnnotationWorldBox(a)
    const w = Math.max(24, b.maxX - b.minX)
    const h = Math.max(8, b.maxY - b.minY)
    annBoxes.set(a.id, { x: b.minX, y: b.minY, w, h })
    minX = Math.min(minX, b.minX)
    minY = Math.min(minY, b.minY)
    maxX = Math.max(maxX, b.maxX)
    maxY = Math.max(maxY, b.maxY)
  }

  const groupRects: Array<{ group: FlowCanvasGroup; x: number; y: number; w: number; h: number }> = []
  for (const g of groups) {
    const rect = computeGroupFrameRect(getGroupMemberIds(g), nodes, [], annotations)
    if (!rect) continue
    groupRects.push({ group: g, x: rect.x, y: rect.y, w: rect.w, h: rect.h })
    minX = Math.min(minX, rect.x)
    minY = Math.min(minY, rect.y)
    maxX = Math.max(maxX, rect.x + rect.w)
    maxY = Math.max(maxY, rect.y + rect.h)
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return null

  // 预加载全部媒体节点位图（限制最多 24 张防止超大画布拖慢）
  const mediaNodes = nodes
    .filter((n) => n.kind === 'IMAGE' || n.kind === 'VIDEO')
    .slice(0, 24)
  const bitmapEntries = await Promise.all(
    mediaNodes.map(async (n) => [n.id, await resolveNodeBitmap(n)] as const),
  )
  const bitmaps = new Map(bitmapEntries)

  // 计算自适应 16:9 Fit-to-View 变换（带舒朗暗房留白，单卡不过度放大）
  const contentW = Math.max(120, maxX - minX)
  const contentH = Math.max(120, maxY - minY)
  const pad = Math.max(68, Math.min(220, Math.max(contentW, contentH) * 0.13))
  const paddedW = contentW + pad * 2
  const paddedH = contentH + pad * 2
  const scale = Math.min(COVER_W / paddedW, COVER_H / paddedH, 1.02)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const toX = (wx: number) => COVER_W / 2 + (wx - cx) * scale
  const toY = (wy: number) => COVER_H / 2 + (wy - cy) * scale

  const canvas = document.createElement('canvas')
  canvas.width = COVER_W
  canvas.height = COVER_H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // 1. 纯黑暗房底色 + 极淡光学中心微光 + 精致点阵
  ctx.fillStyle = '#060606'
  ctx.fillRect(0, 0, COVER_W, COVER_H)

  const glow = ctx.createRadialGradient(
    COVER_W * 0.5,
    COVER_H * 0.46,
    24,
    COVER_W * 0.5,
    COVER_H * 0.5,
    COVER_W * 0.62,
  )
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.032)')
  glow.addColorStop(1, 'rgba(6, 6, 6, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, COVER_W, COVER_H)

  const gridStep = Math.max(22, Math.min(44, Math.round(64 * scale)))
  ctx.fillStyle = 'rgba(255, 255, 255, 0.055)'
  for (let gx = (COVER_W / 2) % gridStep; gx < COVER_W; gx += gridStep) {
    for (let gy = (COVER_H / 2) % gridStep; gy < COVER_H; gy += gridStep) {
      ctx.fillRect(gx, gy, 1, 1)
    }
  }

  // 2. 分组托盘框
  for (const { group, x, y, w, h } of groupRects) {
    const sx = toX(x)
    const sy = toY(y)
    const sw = w * scale
    const sh = h * scale
    const r = Math.max(4, Math.min(14, 18 * scale))
    drawRoundedRect(ctx, sx, sy, sw, sh, r)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.028)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)'
    ctx.lineWidth = 1
    ctx.stroke()

    if (group.label && sw > 60 && scale > 0.16) {
      const fontSize = Math.max(8, Math.min(13, Math.round(18 * scale)))
      ctx.font = `600 ${fontSize}px "Noto Sans SC", "PingFang SC", sans-serif`
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)'
      ctx.textBaseline = 'bottom'
      ctx.fillText(group.label.slice(0, 22), sx + 6, Math.max(fontSize + 4, sy - 5))
    }
  }

  // 3. 光学贝塞尔连线
  if (edges.length > 0) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)'
    ctx.lineWidth = Math.max(1, Math.min(2, 2.2 * scale))
    for (const e of edges) {
      const fromBox = nodeBoxes.get(e.from)
      const toBox = nodeBoxes.get(e.to)
      if (!fromBox || !toBox) continue
      const x1 = toX(fromBox.x + fromBox.w)
      const y1 = toY(fromBox.y + fromBox.h / 2)
      const x2 = toX(toBox.x)
      const y2 = toY(toBox.y + toBox.h / 2)
      const dx = Math.max(24, Math.abs(x2 - x1) * 0.46)
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.bezierCurveTo(x1 + dx, y1, x2 - dx, y2, x2, y2)
      ctx.stroke()

      ctx.fillStyle = 'rgba(255, 255, 255, 0.56)'
      ctx.beginPath()
      ctx.arc(x1, y1, Math.max(1.5, 2.6 * scale), 0, Math.PI * 2)
      ctx.arc(x2, y2, Math.max(1.5, 2.6 * scale), 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // 4. 画布独立标注（分割线 & 自由排版文本）
  for (const a of annotations) {
    const ab = annBoxes.get(a.id)
    if (!ab) continue
    const sx = toX(ab.x)
    const sy = toY(ab.y)
    const sw = ab.w * scale
    const sh = ab.h * scale
    if (a.kind === 'divider') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)'
      ctx.lineWidth = 1
      ctx.beginPath()
      if (a.orientation === 'vertical') {
        ctx.moveTo(sx + sw / 2, sy)
        ctx.lineTo(sx + sw / 2, sy + sh)
      } else {
        ctx.moveTo(sx, sy + sh / 2)
        ctx.lineTo(sx + sw, sy + sh / 2)
      }
      ctx.stroke()
    } else if (a.kind === 'text' && a.text?.trim()) {
      const basePx =
        a.size === 'display' ? 38 : a.size === 'title' ? 24 : a.size === 'caption' ? 13 : 16
      const fs = Math.max(6, Math.min(26, Math.round(basePx * scale)))
      ctx.save()
      ctx.beginPath()
      ctx.rect(sx, sy, Math.max(12, sw), Math.max(12, sh))
      ctx.clip()
      ctx.font = `${a.bold || a.size === 'display' || a.size === 'title' ? 600 : 400} ${fs}px "Noto Sans SC", "PingFang SC", sans-serif`
      ctx.fillStyle = a.tone === 'subtle' ? 'rgba(255,255,255,0.46)' : 'rgba(255,255,255,0.82)'
      ctx.textBaseline = 'top'
      ctx.fillText(a.text.replace(/\s+/g, ' ').trim().slice(0, 40), sx, sy)
      ctx.restore()
    }
  }

  // 5. 全部画布节点（按类型精准绘制，零工具条/按钮）
  for (const n of nodes) {
    const nb = nodeBoxes.get(n.id)
    if (!nb) continue
    const sx = toX(nb.x)
    const sy = toY(nb.y)
    const sw = Math.max(6, nb.w * scale)
    const sh = Math.max(6, nb.h * scale)
    const r = Math.max(2.5, Math.min(11, 14 * scale))

    const bmp = bitmaps.get(n.id)
    if (bmp?.img) {
      ctx.save()
      drawRoundedRect(ctx, sx, sy, sw, sh, r)
      ctx.clip()
      // object-fit: cover 居中裁切
      const iw = bmp.img.naturalWidth
      const ih = bmp.img.naturalHeight
      const imgAspect = iw / Math.max(1, ih)
      const boxAspect = sw / Math.max(1, sh)
      let drawW = sw
      let drawH = sh
      let drawX = sx
      let drawY = sy
      if (imgAspect > boxAspect) {
        drawW = sh * imgAspect
        drawX = sx - (drawW - sw) / 2
      } else {
        drawH = sw / imgAspect
        drawY = sy - (drawH - sh) / 2
      }
      ctx.drawImage(bmp.img, drawX, drawY, drawW, drawH)
      ctx.restore()

      drawRoundedRect(ctx, sx, sy, sw, sh, r)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)'
      ctx.lineWidth = 1
      ctx.stroke()

      // 视频节点极小居中播放三角印记（纯图形零文字）
      if (bmp.isVideo && sw > 36 && sh > 28) {
        const pr = Math.max(7, Math.min(13, Math.min(sw, sh) * 0.14))
        const px = sx + sw / 2
        const py = sy + sh / 2
        ctx.fillStyle = 'rgba(6, 6, 6, 0.62)'
        ctx.beginPath()
        ctx.arc(px, py, pr, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
        ctx.beginPath()
        ctx.moveTo(px - pr * 0.28, py - pr * 0.42)
        ctx.lineTo(px + pr * 0.48, py)
        ctx.lineTo(px - pr * 0.28, py + pr * 0.42)
        ctx.closePath()
        ctx.fill()
      }
      continue
    }

    if (n.kind === 'DOCUMENT') {
      drawRoundedRect(ctx, sx, sy, sw, sh, r)
      ctx.fillStyle = '#141418'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)'
      ctx.lineWidth = 1
      ctx.stroke()

      const padInner = Math.max(4, Math.min(12, sw * 0.08))
      const innerW = Math.max(4, sw - padInner * 2)
      let curY = sy + padInner
      if (sh > 26 && sw > 36) {
        // 标题行
        const titleText = (n.title || '').trim()
        const fontSize = Math.max(7, Math.min(12, Math.round(16 * scale)))
        if (titleText && fontSize >= 8 && sw > 54) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(sx + padInner, curY, innerW, fontSize + 4)
          ctx.clip()
          ctx.font = `600 ${fontSize}px "Noto Sans SC", "PingFang SC", sans-serif`
          ctx.fillStyle = 'rgba(255, 255, 255, 0.86)'
          ctx.textBaseline = 'top'
          ctx.fillText(titleText.slice(0, 22), sx + padInner, curY)
          ctx.restore()
          curY += fontSize + Math.max(5, padInner * 0.6)
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.44)'
          ctx.fillRect(sx + padInner, curY, innerW * 0.56, Math.max(2, 3.5 * scale))
          curY += Math.max(6, 9 * scale)
        }
        // 正文极简版式横线
        const lineH = Math.max(1.5, Math.min(3, 3 * scale))
        const lineGap = Math.max(4, Math.min(8, 8 * scale))
        const widths = [0.92, 0.84, 0.96, 0.72, 0.88, 0.6]
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
        for (let i = 0; i < widths.length && curY + lineH < sy + sh - padInner; i++) {
          ctx.fillRect(sx + padInner, curY, innerW * widths[i], lineH)
          curY += lineH + lineGap
        }
      }
      continue
    }

    if (n.kind === 'AUDIO') {
      drawRoundedRect(ctx, sx, sy, sw, sh, r)
      ctx.fillStyle = '#121216'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)'
      ctx.lineWidth = 1
      ctx.stroke()

      if (sw > 28 && sh > 16) {
        const bars = 13
        const gap = (sw * 0.68) / bars
        const startX = sx + sw * 0.16
        const midY = sy + sh * 0.5
        const profile = [0.22, 0.48, 0.72, 0.36, 0.88, 0.64, 0.96, 0.54, 0.78, 0.4, 0.62, 0.3, 0.2]
        ctx.fillStyle = 'rgba(255, 255, 255, 0.68)'
        for (let i = 0; i < bars; i++) {
          const bh = Math.max(3, sh * 0.52 * profile[i % profile.length])
          ctx.fillRect(startX + i * gap, midY - bh / 2, Math.max(1.5, gap * 0.42), bh)
        }
      }
      continue
    }

    // 空工具卡 / 待生成占位卡
    drawRoundedRect(ctx, sx, sy, sw, sh, r)
    ctx.fillStyle = '#101014'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
    ctx.lineWidth = 1
    ctx.stroke()
    if (sw > 24 && sh > 24) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'
      ctx.beginPath()
      ctx.arc(sx + sw / 2, sy + sh / 2, Math.max(2, Math.min(4, Math.min(sw, sh) * 0.06)), 0, Math.PI * 2)
      ctx.fill()
    }
  }

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob)
          return
        }
        canvas.toBlob((pngBlob) => resolve(pngBlob), 'image/png')
      },
      'image/webp',
      0.86,
    )
  })
}

/* ==================== 防抖异步封面同步器 ==================== */

interface PendingCoverSnapshot {
  projectId: number
  signature: string
  nodes: FlowCanvasNode[]
  edges: WorkflowEdge[]
  groups: FlowCanvasGroup[]
  annotations: FlowCanvasAnnotation[]
}

const uploadedSigByProject = new Map<number, string>()
let coverTimer: number | null = null
let pendingSnapshot: PendingCoverSnapshot | null = null
let uploadingCover = false

async function runUploadSnapshot(snap: PendingCoverSnapshot) {
  if (uploadedSigByProject.get(snap.projectId) === snap.signature) return
  if (uploadingCover) return
  uploadingCover = true
  try {
    if (snap.nodes.length === 0 && snap.annotations.length === 0) {
      await api(`/api/workshop/projects/${snap.projectId}/workspace/cover`, { method: 'DELETE' })
      uploadedSigByProject.set(snap.projectId, snap.signature)
      return
    }
    const blob = await renderCleanCanvasCoverBlob(
      snap.nodes,
      snap.edges,
      snap.groups,
      snap.annotations,
    )
    if (!blob) return
    const ext = blob.type === 'image/png' ? 'png' : 'webp'
    const file = new File([blob], `cover.${ext}`, { type: blob.type || 'image/webp' })
    await uploadFile(`/api/workshop/projects/${snap.projectId}/workspace/cover`, file)
    uploadedSigByProject.set(snap.projectId, snap.signature)
  } catch {
    // 封面同步为非关键后台任务，静默忽略偶发网络抖动
  } finally {
    uploadingCover = false
  }
}

export function scheduleCanvasCoverCapture(
  projectId: number,
  nodes: FlowCanvasNode[],
  edges: WorkflowEdge[],
  groups: FlowCanvasGroup[],
  annotations: FlowCanvasAnnotation[],
  delayMs = 2000,
) {
  if (!projectId) return
  const signature = computeCanvasCoverSignature(nodes, edges, groups, annotations)
  if (uploadedSigByProject.get(projectId) === signature) return

  pendingSnapshot = {
    projectId,
    signature,
    nodes: [...nodes],
    edges: [...edges],
    groups: [...groups],
    annotations: [...annotations],
  }
  if (coverTimer != null) {
    window.clearTimeout(coverTimer)
  }
  coverTimer = window.setTimeout(() => {
    coverTimer = null
    const snap = pendingSnapshot
    pendingSnapshot = null
    if (snap) void runUploadSnapshot(snap)
  }, delayMs)
}

export function flushCanvasCoverCapture(projectId?: number | null) {
  if (coverTimer != null) {
    window.clearTimeout(coverTimer)
    coverTimer = null
  }
  const snap = pendingSnapshot
  pendingSnapshot = null
  if (!snap) return
  if (projectId != null && snap.projectId !== projectId) return
  void runUploadSnapshot(snap)
}

export function markCanvasCoverSignatureSeeded(
  projectId: number,
  nodes: FlowCanvasNode[],
  edges: WorkflowEdge[],
  groups: FlowCanvasGroup[],
  annotations: FlowCanvasAnnotation[],
) {
  uploadedSigByProject.set(
    projectId,
    computeCanvasCoverSignature(nodes, edges, groups, annotations),
  )
}
