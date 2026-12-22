const MEDIA_PREFIX_RE =
  /^\/(homepage-assets|glossary-assets|home-showcase|home-reels|craft-assets|models|brand-logos|skill-covers)\//

const envMap = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
const CDN_BASE = String(envMap?.VITE_MEDIA_CDN_BASE || '')
  .trim()
  .replace(/\/+$/, '')
const MEDIA_VERSION = String(envMap?.VITE_MEDIA_VERSION || '').trim()

/**
 * 解析平台公共媒体路径：
 * - 默认返回同源路径（由 ECS Nginx 提供）
 * - 构建时设置 VITE_MEDIA_CDN_BASE=https://cdn.example.com 即可零改动切至 OSS+CDN
 * - 构建时设置 VITE_MEDIA_VERSION 自动附加 ?v=<hash>，媒体重压后全端立即破除 30 天强缓存
 */
export function resolveMediaUrl(url: string): string {
  if (!url) return url
  if (!MEDIA_PREFIX_RE.test(url)) return url
  const base = CDN_BASE ? `${CDN_BASE}${url}` : url
  if (MEDIA_VERSION && !base.includes('?')) {
    return `${base}?v=${encodeURIComponent(MEDIA_VERSION)}`
  }
  return base
}
