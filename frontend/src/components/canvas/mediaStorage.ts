/* ============================ 画布媒体存储 ============================ */
/* 图片/视频/音频 Blob 持久化到 IndexedDB（localforage），运行时以 objectURL 展示；
   刷新页面后通过 storageKey 重建 objectURL。移植自 infinite-canvas 的 image/file-storage */

import localforage from 'localforage'

import { uid } from './canvasUtils'

const imageStore = localforage.createInstance({ name: 'aigc-canvas', storeName: 'image_files' })
const mediaStore = localforage.createInstance({ name: 'aigc-canvas', storeName: 'media_files' })
const objectUrls = new Map<string, string>()

export type StoredImage = {
  url: string
  storageKey: string
  width: number
  height: number
  bytes: number
  mimeType: string
}

export type StoredMedia = {
  url: string
  storageKey: string
  bytes: number
  mimeType: string
  width?: number
  height?: number
  durationMs?: number
}

/** 上传图片 Blob：落库并读取尺寸 */
export async function uploadImage(blob: Blob): Promise<StoredImage> {
  const storageKey = `image:${uid('img')}`
  const url = URL.createObjectURL(blob)
  const meta = await readImageMeta(url)
  if (!meta) {
    URL.revokeObjectURL(url)
    throw new Error('图片读取失败')
  }
  await imageStore.setItem(storageKey, blob)
  objectUrls.set(storageKey, url)
  return { url, storageKey, width: meta.width, height: meta.height, bytes: blob.size, mimeType: blob.type || 'image/png' }
}

/** 上传视频/音频 Blob：落库并读取元信息 */
export async function uploadMediaFile(blob: Blob, prefix: 'video' | 'audio'): Promise<StoredMedia> {
  const storageKey = `${prefix}:${uid(prefix)}`
  const url = URL.createObjectURL(blob)
  const meta = blob.type.startsWith('video/')
    ? await readVideoMeta(url)
    : blob.type.startsWith('audio/')
      ? await readAudioMeta(url)
      : {}
  await mediaStore.setItem(storageKey, blob)
  objectUrls.set(storageKey, url)
  return {
    url,
    storageKey,
    bytes: blob.size,
    mimeType: blob.type || 'application/octet-stream',
    ...meta,
  }
}

/** 按 storageKey 还原 objectURL（内存缓存命中直接返回） */
export async function resolveStorageUrl(storageKey: string, fallback = ''): Promise<string> {
  if (!storageKey) return fallback
  const cached = objectUrls.get(storageKey)
  if (cached) return cached
  const store = storageKey.startsWith('image:') ? imageStore : mediaStore
  const blob = await store.getItem<Blob>(storageKey)
  if (!blob) return fallback
  const url = URL.createObjectURL(blob)
  objectUrls.set(storageKey, url)
  return url
}

/** 删除不再引用的媒体 Blob */
export async function deleteStoredMedia(keys: Iterable<string>) {
  await Promise.all(
    Array.from(new Set(keys)).map(async (key) => {
      const url = objectUrls.get(key)
      if (url) URL.revokeObjectURL(url)
      objectUrls.delete(key)
      const store = key.startsWith('image:') ? imageStore : mediaStore
      await store.removeItem(key)
    }),
  )
}

/** 从任意结构中递归收集 storageKey（清理孤儿 Blob 用） */
export function collectStorageKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (!value || typeof value !== 'object') return keys
  if ('storageKey' in value && typeof (value as { storageKey: unknown }).storageKey === 'string') {
    keys.add((value as { storageKey: string }).storageKey)
  }
  Object.values(value).forEach((item) => {
    if (Array.isArray(item)) item.forEach((child) => collectStorageKeys(child, keys))
    else collectStorageKeys(item, keys)
  })
  return keys
}

/** 清理未在 used 结构中引用的媒体 Blob */
export async function cleanupUnusedMedia(used: unknown) {
  const usedKeys = collectStorageKeys(used)
  const unused: string[] = []
  const sweep = (store: LocalForage) =>
    store.iterate((_value, key) => {
      if (!usedKeys.has(key)) unused.push(key)
    })
  await Promise.all([sweep(imageStore), sweep(mediaStore)])
  if (unused.length) await deleteStoredMedia(unused)
}

/* ---------- 元信息读取 ---------- */

export function readImageMeta(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image.naturalWidth && image.naturalHeight ? { width: image.naturalWidth, height: image.naturalHeight } : null)
    image.onerror = () => resolve(null)
    image.src = url
  })
}

export function readVideoMeta(url: string): Promise<{ width: number; height: number; durationMs?: number }> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    const done = () =>
      resolve({
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
        durationMs: Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : undefined,
      })
    video.onloadedmetadata = done
    video.onerror = done
    video.src = url
  })
}

export function readAudioMeta(url: string): Promise<{ durationMs?: number }> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio')
    const done = () =>
      resolve({ durationMs: Number.isFinite(audio.duration) ? Math.round(audio.duration * 1000) : undefined })
    audio.onloadedmetadata = done
    audio.onerror = done
    audio.src = url
  })
}
