import { HOME_FEED_BLOCKS, type HomeFeedBlock } from '../../home/homeData'
import { LOCAL_INSPIRATION_CATALOG } from '../../workspace/flow/flowInspirationCatalog'
import type { FlowCanvasNode } from '../types'

export interface GallerySearchHit {
  galleryItemId: string
  title: string
  /** 仅呈现 1~2 句精炼核心创意（0 阅读压力，不摊开配方） */
  coreIdea: string
  kind: 'IMAGE' | 'VIDEO'
  url: string
  posterUrl?: string
  /** 隐藏留存的原始完整提示词/参数，仅在用户主动追问「怎么做出来的」时按需展开 */
  hiddenRecipe?: {
    prompt: string
    modelId?: string
    ratio?: string
  }
}

let baseCatalogCache: GallerySearchHit[] | null = null
let mergedCatalogCache: GallerySearchHit[] | null = null
let agentRefLoadPromise: Promise<GallerySearchHit[]> | null = null

function clipCoreIdea(raw: string, max = 56): string {
  const clean = (raw || '').replace(/\s+/g, ' ').trim()
  if (!clean) return '视觉情绪与构图参考'
  const firstSent = clean.split(/[。！？\n]/)[0] || clean
  const target = firstSent.length >= 10 ? firstSent : clean
  return target.length > max ? `${target.slice(0, max)}…` : target
}

function buildBaseGalleryCatalog(): GallerySearchHit[] {
  if (baseCatalogCache) return baseCatalogCache
  const out: GallerySearchHit[] = []
  const seenUrl = new Set<string>()

  // 1. 平台真实首页画廊作品（视频 + 成片 + 核心创意，零生成成本）
  for (const block of HOME_FEED_BLOCKS as HomeFeedBlock[]) {
    if (block.type === 'hero') {
      const h = block.item
      const url = h.mediaKind === 'video' && h.videoSrc ? h.videoSrc : h.image
      if (!url || seenUrl.has(url)) continue
      seenUrl.add(url)
      out.push({
        galleryItemId: `hero:${h.id}`,
        title: clipCoreIdea(h.prompt, 16).replace(/…$/, ''),
        coreIdea: clipCoreIdea(h.prompt, 58),
        kind: h.mediaKind === 'video' && h.videoSrc ? 'VIDEO' : 'IMAGE',
        url,
        posterUrl: h.image,
        hiddenRecipe: { prompt: h.prompt, modelId: h.modelId, ratio: h.ratio },
      })
    } else if (block.type === 'waterfall') {
      for (const it of block.items) {
        const videoUrl = it.afterVideoSrc || it.videoSrc
        const imgUrl = it.afterImage || it.image
        const url = videoUrl || imgUrl
        if (!url || seenUrl.has(url)) continue
        seenUrl.add(url)
        out.push({
          galleryItemId: `wf:${it.id}`,
          title: clipCoreIdea(it.prompt, 16).replace(/…$/, ''),
          coreIdea: clipCoreIdea(it.prompt, 58),
          kind: videoUrl ? 'VIDEO' : 'IMAGE',
          url,
          posterUrl: imgUrl,
          hiddenRecipe: { prompt: it.prompt, modelId: it.modelId, ratio: it.ratio },
        })
      }
    }
  }

  // 2. 本地精选灵感兜底
  for (const card of LOCAL_INSPIRATION_CATALOG) {
    if (!card.url || seenUrl.has(card.url)) continue
    seenUrl.add(card.url)
    out.push({
      galleryItemId: `local:${card.id}`,
      title: card.title,
      coreIdea: clipCoreIdea(card.promptHint || card.styleTag || card.title, 56),
      kind: 'IMAGE',
      url: card.url,
      hiddenRecipe: { prompt: card.promptHint },
    })
  }

  baseCatalogCache = out
  return out
}

/** 按需动态加载 436 条专业影视词库（避免把 ~444KB agentRefData 静态打入 Flow 画布首屏包） */
export function ensureFullGalleryCatalog(): Promise<GallerySearchHit[]> {
  if (mergedCatalogCache) return Promise.resolve(mergedCatalogCache)
  if (agentRefLoadPromise) return agentRefLoadPromise
  agentRefLoadPromise = import('../../home/agentRefData')
    .then(({ AGENT_REF_PRESETS }) => {
      const base = buildBaseGalleryCatalog()
      const seenUrl = new Set(base.map((x) => x.url))
      const refHits: GallerySearchHit[] = []
      for (const preset of AGENT_REF_PRESETS) {
        const demo = preset.demos?.[0]
        if (!demo?.url || seenUrl.has(demo.url)) continue
        seenUrl.add(demo.url)
        const isVid = /\.(mp4|webm|mov)$/i.test(demo.url.split('?')[0])
        refHits.push({
          galleryItemId: `ref:${preset.id}`,
          title: `${preset.groupLabel} · ${preset.label}`,
          coreIdea: clipCoreIdea(preset.summary || preset.tagline, 56),
          kind: isVid ? 'VIDEO' : 'IMAGE',
          url: demo.url,
          hiddenRecipe: { prompt: preset.promptText },
        })
      }
      // 顺序保持：首页画廊 -> 专业词库 -> 本地精选
      const feedPart = base.filter((x) => !x.galleryItemId.startsWith('local:'))
      const localPart = base.filter((x) => x.galleryItemId.startsWith('local:'))
      mergedCatalogCache = [...feedPart, ...refHits, ...localPart]
      return mergedCatalogCache
    })
    .catch(() => buildBaseGalleryCatalog())
  return agentRefLoadPromise
}

function queryCatalog(
  catalog: GallerySearchHit[],
  opts: { query?: string; count?: number; excludeUrls?: Set<string> },
): GallerySearchHit[] {
  const count = Math.max(1, Math.min(8, opts.count ?? 4))
  const exclude = opts.excludeUrls || new Set<string>()
  const q = (opts.query || '').trim().toLowerCase()
  const tokens = q
    .split(/[\s,，、/]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)

  const candidates = catalog.filter((item) => !exclude.has(item.url))
  const pool = candidates.length >= count ? candidates : catalog

  if (!tokens.length) {
    const videos = pool.filter((x) => x.kind === 'VIDEO').slice(0, Math.ceil(count / 2))
    const images = pool.filter((x) => x.kind === 'IMAGE').slice(0, count - videos.length)
    return [...videos, ...images].slice(0, count)
  }

  const scored = pool.map((item, idx) => {
    const hay = `${item.title} ${item.coreIdea} ${item.hiddenRecipe?.prompt || ''}`.toLowerCase()
    let score = 0
    for (const tk of tokens) {
      if (item.title.toLowerCase().includes(tk)) score += 6
      if (hay.includes(tk)) score += 3
      if (tk.length >= 2) {
        let hitChars = 0
        for (const ch of tk) {
          if (hay.includes(ch)) hitChars++
        }
        if (hitChars >= 2) score += hitChars
      }
    }
    return { item, score, idx }
  })

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx)
  return scored.slice(0, count).map((s) => s.item)
}

/**
 * 零成本检索平台真实画廊与专业运镜/光影案例（同步版，立即可用首页画廊+已加载词库，并后台预热全量词库）
 */
export function searchPlatformGallery(opts: {
  query?: string
  count?: number
  excludeUrls?: Set<string>
}): GallerySearchHit[] {
  if (!mergedCatalogCache) void ensureFullGalleryCatalog()
  return queryCatalog(mergedCatalogCache || buildBaseGalleryCatalog(), opts)
}

/** 异步检索（按需动态加载完整 436 条词库后检索） */
export async function searchPlatformGalleryAsync(opts: {
  query?: string
  count?: number
  excludeUrls?: Set<string>
}): Promise<GallerySearchHit[]> {
  const catalog = await ensureFullGalleryCatalog()
  return queryCatalog(catalog, opts)
}

/** 按 galleryItemId 懒读取隐藏配方（同步读取已载入目录） */
export function findGalleryItemRecipe(galleryItemId: string): GallerySearchHit | null {
  const catalog = mergedCatalogCache || buildBaseGalleryCatalog()
  const hit = catalog.find((x) => x.galleryItemId === galleryItemId) || null
  if (!hit && galleryItemId.startsWith('ref:') && !mergedCatalogCache) {
    void ensureFullGalleryCatalog()
  }
  return hit
}

/** 按 galleryItemId 异步读取隐藏配方（确保 436 条词库按需加载完成） */
export async function findGalleryItemRecipeAsync(galleryItemId: string): Promise<GallerySearchHit | null> {
  const catalog = mergedCatalogCache || (galleryItemId.startsWith('ref:') ? await ensureFullGalleryCatalog() : buildBaseGalleryCatalog())
  return catalog.find((x) => x.galleryItemId === galleryItemId) || null
}

/** 解析画幅比例字符串为数值宽/高比（默认 16:9） */
export function parseGalleryAspectRatio(ratioStr?: string): number {
  const s = String(ratioStr || '').trim()
  const m = s.match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/)
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      return Math.max(0.4, Math.min(2.6, a / b))
    }
  }
  return 16 / 9
}

/**
 * 等视觉面积尺寸归一化（目标视觉面积 ≈ 102,000 px²）：
 * 消除“16:9 与 9:16 强制等宽导致竖图大出 3 倍、横图缩成邮票”的视觉失衡：
 * - 16:9 → 426 × 240
 * - 4:3  → 369 × 277
 * - 1:1  → 319 × 319
 * - 3:4  → 277 × 369
 * - 9:16 → 240 × 426
 */
export function computeBalancedMediaSize(ratioStr?: string): {
  w: number
  h: number
  aspect: number
  isPortrait: boolean
} {
  const aspect = parseGalleryAspectRatio(ratioStr)
  const targetArea = 102_000
  const w = Math.max(228, Math.min(456, Math.round(Math.sqrt(targetArea * aspect))))
  const h = Math.round(w / aspect)
  return { w, h, aspect, isPortrait: aspect < 0.92 }
}

/** 将画廊检索命中转化为等视觉面积的画布灵感草稿项 */
export function galleryHitToDraftNode(hit: GallerySearchHit, idx: number): FlowCanvasNode {
  const sz = computeBalancedMediaSize(hit.hiddenRecipe?.ratio)
  return {
    id: `gal_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    type: 'source',
    materialNodeId: null,
    vaultNodeId: null,
    title: hit.title,
    kind: hit.kind,
    color: '#ffffff',
    inColor: '#ffffff',
    x: 0,
    y: 0,
    w: sz.w,
    status: 'done',
    outputUrl: hit.url,
    outputFileRef: '',
    excerpt: hit.coreIdea,
    savedInLib: false,
    galleryItemId: hit.galleryItemId,
    ...(hit.hiddenRecipe?.ratio
      ? {
          params: {
            model: hit.hiddenRecipe.modelId || '',
            ratio: hit.hiddenRecipe.ratio,
            resolution: '',
            prompt: '',
            cost: 0,
          },
        }
      : {}),
  }
}
