const MEDIA_PREFIX_RE =
  /^\/(homepage-assets|home-showcase|craft-assets|director-guide|relight-stage|models|brand-logos|skill-covers|eyecandy-assets|vs-assets)\//

const SIGNED_QUERY_RE =
  /(?:^|[?&])(?:Signature|Expires|x-oss-signature|OSSAccessKeyId|X-Amz-Signature|q-signature)=/i

const NON_RESIZABLE_EXT_RE = /\.(svg|gif|glb|gltf|obj|mp3|wav|m4a|ogg|aac|flac|opus)$/i
const VIDEO_EXT_RE = /\.(mp4|webm|mov|mkv|m4v)$/i

const envMap = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
const CDN_BASE = String(envMap?.VITE_MEDIA_CDN_BASE || '')
  .trim()
  .replace(/\/+$/, '')
const MEDIA_VERSION = String(envMap?.VITE_MEDIA_VERSION || '').trim()
const MEDIA_IMAGE_PROC = String(envMap?.VITE_MEDIA_IMAGE_PROC || '')
  .trim()
  .toLowerCase()
const FILES_THUMB_SUPPORT = String(envMap?.VITE_FILES_THUMB_SUPPORT ?? '1').trim() !== '0'

export interface MediaUrlOptions {
  /** 目标显示宽度（px），用于 CDN/OSS 按需缩放或视频截帧 */
  w?: number
  /** 目标质量（1–100，默认 80） */
  q?: number
  /** 明确指定资源类型（poster 会对视频生成首帧静态图） */
  kind?: 'image' | 'video' | 'poster'
}

function appendQueryParam(url: string, key: string, value: string): string {
  const hashIdx = url.indexOf('#')
  const main = hashIdx >= 0 ? url.slice(0, hashIdx) : url
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : ''
  const sep = main.includes('?') ? '&' : '?'
  return `${main}${sep}${key}=${value}${hash}`
}

function stripQueryAndHash(url: string): string {
  return url.split('#')[0].split('?')[0]
}

function shouldApplyOssProcess(resolvedUrl: string, wasStaticPrefix: boolean): boolean {
  if (!CDN_BASE) return false
  if (SIGNED_QUERY_RE.test(resolvedUrl)) return false
  if (/[?&]x-oss-process=/i.test(resolvedUrl)) return false
  if (MEDIA_IMAGE_PROC === 'none' || MEDIA_IMAGE_PROC === 'off') return false
  if (wasStaticPrefix) return MEDIA_IMAGE_PROC === 'oss'
  return MEDIA_IMAGE_PROC === 'oss' && resolvedUrl.startsWith(CDN_BASE + '/')
}

/**
 * 统一解析平台静态媒体、/api/files/** 与远程 CDN/OSS URL：
 * - 单参调用 100% 向后兼容；本地开发（未设 VITE_MEDIA_CDN_BASE）零改动回退同源
 * - 设置 VITE_MEDIA_CDN_BASE 时自动将所有静态公共媒体前缀（含 eyecandy-assets/vs-assets）切至 CDN
 * - 设置 VITE_MEDIA_VERSION 时安全拼接 ?v= / &v=（保留 hash 片段与既有查询串）
 * - 可选 opts ({ w, q, kind })：仅在未签名且启用 OSS 处理时附加 x-oss-process 缩放/截帧参数
 */
export function resolveMediaUrl(url: string, opts?: MediaUrlOptions): string {
  if (!url) return url
  if (/^(data:|blob:)/i.test(url)) return url

  const wasStaticPrefix = MEDIA_PREFIX_RE.test(url)
  let out = wasStaticPrefix && CDN_BASE ? `${CDN_BASE}${url}` : url

  if (wasStaticPrefix && MEDIA_VERSION && !/(?:^|[?&])v=/.test(out.split('#')[0])) {
    out = appendQueryParam(out, 'v', encodeURIComponent(MEDIA_VERSION))
  }

  if (opts?.w && Number.isFinite(opts.w) && opts.w > 0) {
    const cleanPath = stripQueryAndHash(out)
    const width = Math.max(64, Math.min(2560, Math.round(opts.w)))
    const quality = Math.max(30, Math.min(95, Math.round(opts.q ?? 80)))
    const isVideoPath = opts.kind === 'video' || (opts.kind !== 'image' && VIDEO_EXT_RE.test(cleanPath))

    if (shouldApplyOssProcess(out, wasStaticPrefix)) {
      if (opts.kind === 'poster' && isVideoPath) {
        out = appendQueryParam(out, 'x-oss-process', `video/snapshot,t_300,f_jpg,w_${width},m_fast`)
      } else if (!isVideoPath && !NON_RESIZABLE_EXT_RE.test(cleanPath)) {
        out = appendQueryParam(
          out,
          'x-oss-process',
          `image/resize,w_${width},m_lfit/format,webp/quality,q_${quality}`,
        )
      }
    } else if (
      FILES_THUMB_SUPPORT &&
      out.startsWith('/api/files/') &&
      !isVideoPath &&
      !NON_RESIZABLE_EXT_RE.test(cleanPath) &&
      !/(?:^|[?&])w=/.test(out.split('#')[0])
    ) {
      out = appendQueryParam(out, 'w', String(width))
    }
  }

  return out
}

/**
 * 归一化后端返回的 fileRef 或完整/相对 URL，再统一经过 resolveMediaUrl 解析。
 */
export function normalizeMediaUrl(raw?: string | null, opts?: MediaUrlOptions): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  if (!trimmed || /^mock:\/\//i.test(trimmed)) return ''
  if (/^(https?:|data:|blob:|\/)/i.test(trimmed)) {
    return resolveMediaUrl(trimmed, opts)
  }
  return resolveMediaUrl(`/api/files/${trimmed}`, opts)
}
